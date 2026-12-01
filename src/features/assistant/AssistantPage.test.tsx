import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatRequest, CitedJob } from '@/api/schemas'
import { EMPTY_PROFILE } from '@/features/profile/profile'
import { loadProfile, serializeProfile, STORAGE_KEY } from '@/features/profile/storage'
import { REDUCED_MOTION } from '@/hooks/useMediaQuery'
import { renderApp } from '@/test/render'
import { api, server } from '@/test/server'
import { sseFrame, sseResponse } from '@/test/sse'

const answerStream = (text: string, unverified: string[] = [], citedJobs: CitedJob[] = []) => [
  sseFrame('tool_call', { name: 'search_jobs', input: { query: 'nurse', city: 'Brno', k: 10 } }),
  sseFrame('tool_result', { name: 'search_jobs', is_error: false, count: 2 }),
  sseFrame('answer', { text, unverified_urls: unverified, cited_jobs: citedJobs }),
]

const NO_PROFILE = { skills: [], must_have: [], deal_breakers: [] }

function recordChats(respond: (body: ChatRequest) => Response) {
  const bodies: ChatRequest[] = []
  server.use(
    http.post(api('/chat'), async ({ request }) => {
      const body = (await request.json()) as ChatRequest
      bodies.push(body)
      return respond(body)
    }),
  )
  return bodies
}

describe('AssistantPage', () => {
  it('streams tool steps and the answer, and announces it', async () => {
    const bodies = recordChats(() => sseResponse(answerStream('Two nurse jobs in Brno fit you.'), { delayMs: 5 }))
    const { user } = renderApp('/assistant', { profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt' } })
    expect(screen.getByText('Používá nurse.txt')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(screen.getByLabelText('Zpráva')).toHaveValue('')
    expect(screen.getByText('Přemýšlím')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Zastavit odpověď' })).toBeInTheDocument()

    const conversation = screen.getByRole('region', { name: 'Konverzace' })
    expect(await within(conversation).findByText('Two nurse jobs in Brno fit you.')).toBeInTheDocument()
    expect(within(conversation).getByText('1 krok · 2 nalezené nabídky')).toBeInTheDocument()
    expect(within(conversation).getByRole('list', { name: 'Co asistent udělal', hidden: true })).toHaveTextContent(
      'Hledám nabídky: „nurse“ (Brno) · 2 výsledky',
    )
    expect(screen.getByRole('status')).toHaveTextContent(/^Asistent odpověděl\.$/)
    expect(screen.queryByText('Přemýšlím')).not.toBeInTheDocument()
    expect(bodies[0]).toEqual({
      message: 'Which jobs fit me?',
      cv_id: 'c0ffee00-0000-4000-8000-000000000001',
      history: [],
      profile: NO_PROFILE,
    })
    expect(within(conversation).getByRole('article', { name: 'Which jobs fit me?' })).toBeInTheDocument()
  })

  it('keeps the conversation, and an answer still streaming, while the user looks at another page', async () => {
    let release = () => {}
    const answerHeld = new Promise<void>((resolve) => {
      release = resolve
    })
    const bodies = recordChats((body) => {
      const [toolCall, toolResult, answer] = answerStream(`Odpověď na: ${body.message}`)
      const encoder = new TextEncoder()
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(`${toolCall}${toolResult}`))
          if (bodies.length === 1) await answerHeld
          controller.enqueue(encoder.encode(answer ?? ''))
          controller.close()
        },
      })
      return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } })
    })
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Co mi sedí?{Enter}')
    expect(await screen.findByText('Přemýšlím')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Shody' }))
    expect(screen.queryByRole('region', { name: 'Konverzace' })).not.toBeInTheDocument()
    release()
    await user.click(screen.getByRole('link', { name: 'Asistent' }))

    const conversation = await screen.findByRole('region', { name: 'Konverzace' })
    expect(await within(conversation).findByText('Odpověď na: Co mi sedí?')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Zpráva'), 'A v Brně?{Enter}')
    expect(await within(conversation).findByText('Odpověď na: A v Brně?')).toBeInTheDocument()
    expect(bodies[1]?.history).toEqual([
      { role: 'user', content: 'Co mi sedí?' },
      { role: 'assistant', content: 'Odpověď na: Co mi sedí?' },
    ])
  })

  it('says when the answer was replayed from the cache', async () => {
    recordChats(() =>
      sseResponse([
        sseFrame('tool_call', { name: 'search_jobs', input: { q: 'nurse' }, cached: true }),
        sseFrame('tool_result', { name: 'search_jobs', is_error: false, count: 2, cached: true }),
        sseFrame('answer', { text: 'Two jobs fit.', unverified_urls: [], cached: true }),
      ]),
    )
    const { user } = renderApp('/assistant')
    await user.click(screen.getByRole('button', { name: 'Které otevřené nabídky sedí na moje CV?' }))
    expect(await screen.findByText('Two jobs fit.')).toBeInTheDocument()
    expect(screen.getByText(/^Odpověď z mezipaměti/)).toBeInTheDocument()
  })

  it("sends the profile's skills, must-haves and deal-breakers with every question, as they are then", async () => {
    const bodies = recordChats((body) => sseResponse(answerStream(`Answer to ${body.message}`)))
    const profile = { skills: ['first aid', 'patient care'], mustHave: ['  hpp '], dealBreakers: ['night shifts', 'night shifts'] }
    const { user } = renderApp('/assistant', { profile })
    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    await screen.findByText('Answer to Which jobs fit me?')
    expect(bodies[0]?.profile).toEqual({
      skills: ['first aid', 'patient care'],
      must_have: ['hpp'],
      deal_breakers: ['night shifts'],
    })

    // The profile is edited in another tab while the conversation goes on.
    const text = serializeProfile({ ...EMPTY_PROFILE, ...profile, dealBreakers: ['weekends'] })
    localStorage.setItem(STORAGE_KEY, text)
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: text }))
    await user.type(screen.getByLabelText('Zpráva'), 'And now?{Enter}')
    await screen.findByText('Answer to And now?')
    expect(bodies[1]?.profile.deal_breakers).toEqual(['weekends'])
  })

  it('names a job the API cites on its chip, and keeps the site for a link it did not name', async () => {
    const nurse = { url: 'https://jobs.example/1', title: 'Nurse, surgical ward', company: 'Brno University Hospital' }
    const forged = { url: 'https://made.up/9', title: 'Forged', company: 'Nobody' }
    const answer = 'Try https://jobs.example/1, https://jobs.example/2, [this one](https://jobs.example/1) or https://made.up/9.'
    recordChats(() => sseResponse(answerStream(answer, ['https://made.up/9'], [nurse, forged])))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Kde?{Enter}')
    const conversation = screen.getByRole('region', { name: 'Konverzace' })

    const chip = await within(conversation).findByRole('link', { name: /^Nurse, surgical ward · Brno University Hospital/ })
    expect(chip).toHaveAttribute('href', 'https://jobs.example/1')
    expect(chip).toHaveAttribute('title', 'Nurse, surgical ward · Brno University Hospital')
    expect(within(conversation).getByRole('link', { name: /^jobs\.example · nabídka/ })).toHaveAttribute('href', 'https://jobs.example/2')
    const named = within(conversation).getByRole('link', { name: /^this one/ })
    expect(named).toHaveAttribute('title', 'Nurse, surgical ward · Brno University Hospital')
    expect(within(conversation).queryByRole('link', { name: /Forged/ })).not.toBeInTheDocument()
    expect(within(conversation).getByText(/odkaz neověřený/)).toBeInTheDocument()
  })

  it('sends earlier turns as history with the next question', async () => {
    const bodies = recordChats((body) => sseResponse(answerStream(`Answer to ${body.message}`)))
    const { user } = renderApp('/assistant')
    await user.click(screen.getByRole('button', { name: 'Které otevřené nabídky sedí na moje CV?' }))
    await screen.findByText('Answer to Které otevřené nabídky sedí na moje CV?')
    await user.type(screen.getByLabelText('Zpráva'), 'And in Prague?')
    await user.click(screen.getByRole('button', { name: 'Odeslat' }))
    await screen.findByText('Answer to And in Prague?')

    expect(bodies[1]?.history).toEqual([
      { role: 'user', content: 'Které otevřené nabídky sedí na moje CV?' },
      { role: 'assistant', content: 'Answer to Které otevřené nabídky sedí na moje CV?' },
    ])
  })

  it('warns about links the assistant could not verify', async () => {
    recordChats(() => sseResponse(answerStream('Apply at https://made.up/job', ['https://made.up/job'])))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Where do I apply?{Enter}')
    expect(await screen.findByText(/nepocházejí z nabídek/)).toBeInTheDocument()
    expect(screen.getByText('https://made.up/job')).not.toHaveAttribute('href')
    expect(screen.queryByRole('link', { name: /made\.up/ })).not.toBeInTheDocument()
    expect(screen.getByText(/odkaz neověřený/)).toBeInTheDocument()
  })

  it('never trusts a link the API read differently, even when its unverified list is empty', async () => {
    const answer = 'Real: [Sestra](https://jobs.test/1). Fake: [web](https://evil.test/a_(b)), HTTPS://evil.test/up, https://evil.test/{x}'
    recordChats(() => sseResponse(answerStream(answer, [])))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Where do I apply?{Enter}')
    expect(await screen.findByRole('link', { name: /Sestra/ })).toHaveAttribute('href', 'https://jobs.test/1')
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.includes('evil'))).toEqual([])
    expect(screen.getByText(/nepocházejí z nabídek/)).toBeInTheDocument()
  })

  it('never trusts an invented link in Czech or other typographic quotes', async () => {
    // The API's pattern ends each URL at the quote and finds none of the evil ones in a tool result.
    const answer = 'Nabídka: „https://evil.test/a“. Další: «https://evil.test/b» a [Sestra](https://evil.test/c“). Pravá: „https://jobs.test/1“.'
    recordChats(() => sseResponse(answerStream(answer, ['https://evil.test/a', 'https://evil.test/b', 'https://evil.test/c'])))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Where do I apply?{Enter}')
    expect(await screen.findByRole('link', { name: /jobs\.test/ })).toHaveAttribute('href', 'https://jobs.test/1')
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.includes('evil'))).toEqual([])
    expect(screen.getAllByText(/odkaz neověřený/)).toHaveLength(3)
  })

  it('shows an error event from the agent as an alert, worded by its code', async () => {
    recordChats(() =>
      sseResponse([sseFrame('error', { code: 'timeout', message: 'The model would rather not say why.' })]),
    )
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Odpověď trvala příliš dlouho.')
  })

  it('shows a rate limit before the stream as an alert', async () => {
    server.use(
      http.post(api('/chat'), () =>
        HttpResponse.json({ detail: 'slow down' }, { status: 429, headers: { 'Retry-After': '12' } }),
      ),
    )
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Příliš mnoho požadavků. Zkuste to znovu za 12 s.')
  })

  it('gives the id of a failed question to quote', async () => {
    recordChats(() => HttpResponse.json({ detail: 'boom', code: 'internal_error' }, { status: 500, headers: { 'X-Request-ID': 'chat-42' } }))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ve službě nastala chyba.')
    expect(screen.getByText('Kód pro nahlášení chyby:')).toHaveTextContent('chat-42')
  })

  it('keeps a CV read in another tab while the question sent with the old one failed', async () => {
    const newCv = { ...EMPTY_PROFILE, cvId: '7d2e4f60-3b1a-4c8e-9f2d-5a6b7c8d9e01', cvName: 'new.pdf' }
    recordChats(() => {
      // The other tab saves its profile, and this tab hears of it, before the 404 arrives.
      const text = serializeProfile(newCv)
      localStorage.setItem(STORAGE_KEY, text)
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: text }))
      return HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })
    })
    const { user } = renderApp('/assistant', { profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt' } })
    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/mezitím se změnilo vaše CV/i)
    expect(screen.getByRole('button', { name: 'Zkusit znovu' })).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: newCv.cvId, cvName: 'new.pdf' })
  })

  it('forgets a CV the API no longer has and asks again without it', async () => {
    const bodies = recordChats((body) =>
      body.cv_id
        ? HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })
        : sseResponse(answerStream('Without a CV: two jobs.')),
    )
    const { user } = renderApp('/assistant', {
      profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt', cvExpiresAt: '2026-10-31T00:00:00Z' },
    })
    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/vaše CV už není uložené/i)
    expect(screen.getByText('CV už není uložené')).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: null, cvName: 'nurse.txt', cvExpiresAt: null })

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByText('Without a CV: two jobs.')).toBeInTheDocument()
    expect(bodies.map((body) => body.cv_id)).toEqual(['c0ffee00-0000-4000-8000-000000000001', null])
  })

  it('says the answer was cut off when the stream ends early', async () => {
    recordChats(() => sseResponse([sseFrame('tool_call', { name: 'search_jobs', input: {} })]))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/skončil dřív, než odpověděl/)
    expect(screen.queryByText('Přemýšlím')).not.toBeInTheDocument()
  })

  it('stops a streaming answer', async () => {
    let release = () => {}
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve
    })
    recordChats(() => sseResponse([sseFrame('tool_call', { name: 'search_jobs', input: { query: 'x' } })], { holdOpen }))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    await screen.findByText(/Hledám nabídky/)

    await user.click(screen.getByRole('button', { name: 'Zastavit odpověď' }))
    expect(await screen.findByText('Zastaveno.', { selector: 'p:not(output *)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Odeslat' })).toBeInTheDocument()
    release()
  })

  it('keeps an answer that came before a late Stop or error, and sends it as history', async () => {
    let release = () => {}
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve
    })
    const bodies = recordChats((body) =>
      body.history.length
        ? sseResponse(answerStream('Second answer.'))
        : sseResponse(
            [
              sseFrame('answer', { text: 'First answer.', unverified_urls: [] }),
              sseFrame('error', { code: 'timeout', message: 'The answer took too long, try again later.' }),
            ],
            { holdOpen },
          ),
    )
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'First?{Enter}')
    expect(await screen.findByText('First answer.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Zastavit odpověď' }))
    await screen.findByRole('button', { name: 'Odeslat' })
    expect(screen.queryByText('Zastaveno.', { selector: 'p:not(output *)' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kopírovat' })).toBeInTheDocument()
    release()

    await user.type(screen.getByLabelText('Zpráva'), 'Second?{Enter}')
    expect(await screen.findByText('Second answer.')).toBeInTheDocument()
    expect(bodies[1]?.history).toEqual([
      { role: 'user', content: 'First?' },
      { role: 'assistant', content: 'First answer.' },
    ])
  })

  it('ignores Enter while an answer is streaming', async () => {
    let release = () => {}
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve
    })
    const bodies = recordChats(() => sseResponse([], { holdOpen }))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'First{Enter}')
    await user.type(screen.getByLabelText('Zpráva'), 'Second{Enter}')
    expect(screen.getByLabelText('Zpráva')).toHaveValue('Second')
    release()
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(bodies).toHaveLength(1)
  })
  it('renders the answer as safe Markdown with listing links', async () => {
    const answer =
      '**Dvě** nabídky:\n\n1. Sestra https://jobs.example/1.\n2. [Pečovatelka](https://jobs.example/2)\n\n' +
      '<img src=x onerror=alert(1)> [klik](javascript:alert(1))'
    recordChats(() => sseResponse(answerStream(answer)))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Kde?{Enter}')
    const conversation = screen.getByRole('region', { name: 'Konverzace' })
    expect(await within(conversation).findByText('Dvě', { selector: 'strong' })).toBeInTheDocument()
    const bare = within(conversation).getByRole('link', { name: /jobs\.example · nabídka/ })
    expect(bare).toHaveAttribute('href', 'https://jobs.example/1')
    expect(bare).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(conversation).getByRole('link', { name: /Pečovatelka/ })).toHaveAttribute('href', 'https://jobs.example/2')
    expect(within(conversation).getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument()
    expect(conversation.querySelector('img')).toBeNull()
    expect(within(conversation).queryByRole('link', { name: 'klik' })).not.toBeInTheDocument()
    expect(within(conversation).getByRole('link', { name: /Pečovatelka/ }).closest('li')?.parentElement?.tagName).toBe('OL')
  })

  it('offers a retry after a failure, held back by Retry-After', async () => {
    let calls = 0
    server.use(
      http.post(api('/chat'), () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json({ detail: 'slow down', code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '1' } })
          : sseResponse(answerStream('Teď to šlo.'))
      }),
    )
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent(/Zkusit znovu/)
    expect(screen.getByRole('button', { name: /Zkusit znovu za 1 s/ })).toBeDisabled()
    await user.click(await screen.findByRole('button', { name: 'Zkusit znovu' }, { timeout: 2500 }))
    expect(await screen.findByText('Teď to šlo.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('starts a new conversation without the earlier history', async () => {
    const bodies = recordChats((body) => sseResponse(answerStream(`Answer to ${body.message}`)))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'First{Enter}')
    await screen.findByText('Answer to First')
    await user.click(screen.getByRole('button', { name: 'Nová konverzace' }))
    expect(screen.queryByText('Answer to First')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Zpráva'), 'Second{Enter}')
    await screen.findByText('Answer to Second')
    expect(bodies[1]?.history).toEqual([])
  })

  it('asks a stopped question again', async () => {
    let release = () => {}
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve
    })
    const bodies = recordChats(() =>
      bodies.length === 1
        ? sseResponse([sseFrame('tool_call', { name: 'search_jobs', input: { query: 'x' } })], { holdOpen })
        : sseResponse(answerStream('Now it is here.')),
    )
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    await screen.findByText(/Hledám nabídky/)
    await user.click(screen.getByRole('button', { name: 'Zastavit odpověď' }))
    await user.click(await screen.findByRole('button', { name: 'Zkusit znovu' }))
    release()
    expect(await screen.findByText('Now it is here.')).toBeInTheDocument()
    expect(bodies.map((body) => body.message)).toEqual(['Hello', 'Hello'])
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('shows an empty answer as one that did not come, with a retry', async () => {
    recordChats(() => sseResponse([sseFrame('answer', { text: '', unverified_urls: [] })]))
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Asistent odpověď nedokončil.')
    expect(screen.getByRole('button', { name: 'Zkusit znovu' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kopírovat' })).not.toBeInTheDocument()
  })

  it('keeps the draft when a suggestion is sent instead', async () => {
    const bodies = recordChats(() => sseResponse(answerStream('Answer.')))
    const { user } = renderApp('/assistant', { profile: { skills: ['svařování'] } })
    await user.type(screen.getByLabelText('Zpráva'), 'My own question')
    await user.click(screen.getByRole('button', { name: 'Kde se uplatní svařování?' }))
    expect(await screen.findByText('Answer.')).toBeInTheDocument()
    expect(bodies.map((body) => body.message)).toEqual(['Kde se uplatní svařování?'])
    expect(screen.getByLabelText('Zpráva')).toHaveValue('My own question')
  })

  it('cuts an over-long question without splitting its last character', async () => {
    const bodies = recordChats(() => sseResponse(answerStream('Ok.')))
    const { user } = renderApp('/assistant')
    // A paste longer than the box allows, with an emoji as the last character the API takes.
    const long = `${'a'.repeat(3999)}😀b`
    const box = screen.getByLabelText('Zpráva')
    box.removeAttribute('maxlength')
    await user.click(box)
    await user.paste(long)
    await user.keyboard('{Enter}')
    await screen.findByText('Ok.')
    expect(bodies[0]?.message).toBe(`${'a'.repeat(3999)}😀`)
  })

  it('suggests questions from the profile', () => {
    renderApp('/assistant', { profile: { cities: ['Olomouc'], skills: ['svařování'] } })
    expect(screen.getByRole('button', { name: 'Práce na zkrácený úvazek – Olomouc a okolí' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kde se uplatní svařování?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Zatím bez CV' })).toHaveAttribute('href', '/')
  })
})

describe('AssistantPage, an answer that comes while the user reads farther up', () => {
  const scrollIntoView = vi.fn<(options?: ScrollIntoViewOptions) => void>()

  /** Sends the steps at once and the answer only once the returned function is called. */
  function holdAnswer(text: string): () => void {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    recordChats(() => {
      const [steps, result, answer] = answerStream(text)
      const encoder = new TextEncoder()
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(`${steps}${result}`))
          await held
          controller.enqueue(encoder.encode(answer ?? ''))
          controller.close()
        },
      })
      return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } })
    })
    return () => release()
  }

  /** A 3000 px page in a 768 px window, scrolled to `top`; the latest exchange starts 2500 px down. */
  function scrollPage(top: number) {
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: top })
    window.dispatchEvent(new Event('scroll'))
  }

  async function ask(question: string) {
    const { user } = renderApp('/assistant')
    await user.type(screen.getByLabelText('Zpráva'), `${question}{Enter}`)
    expect(await screen.findByText('Přemýšlím')).toBeInTheDocument()
    return user
  }

  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 3000 })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() =>
      DOMRect.fromRect({ y: 2500 - window.scrollY, width: 600, height: 200 }),
    )
  })
  afterEach(() => {
    scrollIntoView.mockReset()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    Reflect.deleteProperty(document.documentElement, 'scrollHeight')
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 })
  })

  it('leaves the page where it is and offers a button that jumps to the answer', async () => {
    const release = holdAnswer('Dvě nabídky sedí.')
    const user = await ask('Co mi sedí?')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    scrollPage(0)
    release()

    const button = await screen.findByRole('button', { name: 'Nová odpověď' })
    expect(screen.getByText('Dvě nabídky sedí.')).toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    await user.click(button)
    const exchange = screen.getByRole('article', { name: 'Co mi sedí?' })
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' })
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(exchange)
    expect(exchange).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Nová odpověď' })).not.toBeInTheDocument()
  })

  it('shows no button to a user at the bottom, where the answer comes into view', async () => {
    const release = holdAnswer('Dvě nabídky sedí.')
    await ask('Co mi sedí?')
    scrollPage(3000 - 768)
    release()
    expect(await screen.findByText('Dvě nabídky sedí.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nová odpověď' })).not.toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('drops the button once the user scrolls the exchange into sight', async () => {
    const release = holdAnswer('Dvě nabídky sedí.')
    await ask('Co mi sedí?')
    scrollPage(0)
    release()
    await screen.findByRole('button', { name: 'Nová odpověď' })
    scrollPage(2000)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Nová odpověď' })).not.toBeInTheDocument())
  })

  it('offers no button for an answer the user had already seen before scrolling up', async () => {
    const release = holdAnswer('Dvě nabídky sedí.')
    await ask('Co mi sedí?')
    release()
    expect(await screen.findByText('Dvě nabídky sedí.')).toBeInTheDocument()
    scrollPage(0)
    expect(screen.queryByRole('button', { name: 'Nová odpověď' })).not.toBeInTheDocument()
  })

  it('scrolls without animation for a user who prefers reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === REDUCED_MOTION,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const release = holdAnswer('Dvě nabídky sedí.')
    const user = await ask('Co mi sedí?')
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' })
    scrollPage(0)
    release()
    await user.click(await screen.findByRole('button', { name: 'Nová odpověď' }))
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' })
  })
})
