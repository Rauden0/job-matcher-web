import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NARROW } from '@/hooks/useMediaQuery'
import { renderApp } from '@/test/render'
import { cvFileUpload, cvUpload, searchHits } from '@/test/fixtures'
import { api, server } from '@/test/server'
import { loadProfile } from './storage'
import type { TurnstileApi } from './Turnstile'

type User = ReturnType<typeof renderApp>['user']

const OLD_CV_ID = '0b5a6d3e-7c1f-4e2a-8d9b-1a2b3c4d5e6f'
const CV_TEXT = 'Registered nurse, 4 years on a surgical ward in Brno. First aid instructor. Patient care.'

/** Opens the paste section (closed at first) and types into it. */
async function typeCv(user: User, text: string) {
  const summary = screen.getByText('Nemáte soubor? Vložit text')
  if (!summary.closest('details')?.open) await user.click(summary)
  await user.type(screen.getByLabelText('Text CV'), text)
}

async function pasteCv(user: User, text = CV_TEXT) {
  await typeCv(user, text)
  await user.click(screen.getByRole('button', { name: 'Přečíst vložený text' }))
}

describe('ProfilePage', () => {
  it('counts the pasted CV in characters as the API does, an emoji as one', async () => {
    const { user } = renderApp('/')
    await typeCv(user, '😀'.repeat(25))
    expect(screen.getByRole('button', { name: 'Přečíst vložený text' })).toBeDisabled()
    expect(screen.getByText('Aspoň 50 znaků (zatím 25)')).toBeInTheDocument()
  })

  it('reads a pasted CV into skills, years and city, and remembers it', async () => {
    const { user } = renderApp('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/kdo jste/i)

    await typeCv(user, 'Too short')
    const button = screen.getByRole('button', { name: 'Přečíst vložený text' })
    expect(button).toBeDisabled()
    expect(screen.getByText(/aspoň 50 znaků/i)).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Text CV'))
    await user.type(screen.getByLabelText('Text CV'), CV_TEXT)
    await user.click(button)

    expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    expect(screen.getByText('2 dovednosti · nové CV je nahradí')).toBeInTheDocument()
    expect(screen.getByText(/2 dovednosti · 4 roky praxe · Brno · cs, en/)).toBeInTheDocument()
    expect(screen.getByLabelText('Roky praxe')).toHaveValue(4)
    expect(screen.getByLabelText('Bydliště')).toHaveValue('Brno')
    expect(screen.getByRole('button', { name: 'Odebrat patient care' })).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ skills: ['patient care', 'first aid'], cities: ['Brno'] })
    expect(screen.getByText(/služba ho uchová do .+, pak ho smaže/i)).toBeInTheDocument()
  })

  it('says when the API deletes the CV, on the date the API gave', async () => {
    const { user } = renderApp('/')
    await pasteCv(user)
    expect(await screen.findByText('Služba ho uchová do 25. 12. 2026, pak ho smaže.')).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvExpiresAt: '2026-12-25T08:00:00Z' })
  })

  it('says only that the CV is deleted after a while when the API gives no date', async () => {
    // An API from before it sent `expires_at`.
    const undated = { ...cvUpload, expires_at: undefined }
    server.use(http.post(api('/cv'), () => HttpResponse.json(undated, { status: 201 })))
    const { user } = renderApp('/')
    await pasteCv(user)
    expect(await screen.findByText('Služba ho po určité době smaže.')).toBeInTheDocument()
    expect(screen.queryByText(/uchová do/)).not.toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvExpiresAt: null })
  })

  it('keeps the years and city a CV does not state, instead of a 0-year filter', async () => {
    // What the API reads from a CV with no employment dates and no address.
    const undated = { ...cvUpload, profile: { ...cvUpload.profile, years_experience: 0, city: null } }
    server.use(http.post(api('/cv'), () => HttpResponse.json(undated, { status: 201 })))
    const { user } = renderApp('/', { profile: { years: 5, city: 'Olomouc' } })
    await pasteCv(user)
    expect(await screen.findByText(/2 dovednosti · cs, en/)).toBeInTheDocument()
    expect(screen.queryByText(/0 let praxe/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Roky praxe')).toHaveValue(5)
    expect(screen.getByLabelText('Roky praxe')).toHaveAccessibleDescription(/víc let praxe, se nezobrazí/)
    expect(screen.getByLabelText('Bydliště')).toHaveValue('Olomouc')
    expect(loadProfile()).toMatchObject({ years: 5, city: 'Olomouc' })
  })

  // null is how the API says a CV states no experience; 0 is what it said before.
  it.each([null, 0])('leaves the years empty and unfiltered when a CV states none (%j)', async (years) => {
    const undated = { ...cvUpload, profile: { ...cvUpload.profile, years_experience: years } }
    let query: URLSearchParams | undefined
    server.use(
      http.post(api('/cv'), () => HttpResponse.json(undated, { status: 201 })),
      http.get(api('/jobs/search'), ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json(searchHits)
      }),
    )
    const { user, router } = renderApp('/')
    await pasteCv(user)
    // No "N let praxe" between the skills and the city.
    expect(await screen.findByText(/^ ?2 dovednosti · Brno · cs, en\. /)).toBeInTheDocument()
    expect(screen.getByLabelText('Roky praxe')).toHaveValue(null)
    expect(loadProfile().years).toBeNull()

    await router.navigate('/matches')
    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(query?.has('max_years_required')).toBe(false)
  })

  it('deletes the CV after a confirmation and keeps the skills', async () => {
    const deleted: string[] = []
    server.use(
      http.delete(api('/cv/:id'), ({ params }) => {
        deleted.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user } = renderApp('/', { profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt', skills: ['cooking'] } })
    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    await user.click(screen.getByRole('button', { name: 'Ponechat' }))
    expect(deleted).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    await user.click(screen.getByRole('button', { name: 'Smazat natrvalo' }))
    expect(await screen.findByRole('status')).toHaveTextContent('CV je ze služby smazané.')
    expect(deleted).toEqual(['c0ffee00-0000-4000-8000-000000000001'])
    expect(screen.queryByText('nurse.txt')).not.toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: null, cvName: null, skills: ['cooking'] })
  })

  it('keeps keyboard focus through the delete confirmation', async () => {
    let fail = true
    server.use(
      http.delete(api('/cv/:id'), () =>
        fail ? HttpResponse.json({ detail: 'boom', code: 'internal_error' }, { status: 500 }) : new HttpResponse(null, { status: 204 }),
      ),
    )
    const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'nurse.txt' } })
    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    expect(screen.getByRole('button', { name: 'Smazat natrvalo' })).toHaveFocus()
    await user.keyboard('{Tab}{Enter}')
    expect(screen.getByRole('button', { name: 'Smazat CV' })).toHaveFocus()

    await user.keyboard('{Enter}{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ve službě nastala chyba.')
    expect(screen.getByRole('button', { name: 'Smazat CV' })).toHaveFocus()

    fail = false
    await user.keyboard('{Enter}{Enter}')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('CV je ze služby smazané.'))
    expect(screen.getByRole('status')).toHaveFocus()
  })

  it('stops saying the CV was deleted once a new one is read', async () => {
    const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'nurse.txt' } })
    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    await user.click(screen.getByRole('button', { name: 'Smazat natrvalo' }))
    expect(await screen.findByRole('status')).toHaveTextContent('CV je ze služby smazané.')

    await pasteCv(user)
    expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    expect(screen.getByRole('status')).not.toHaveTextContent('smazané')
    expect(screen.getByRole('status')).toHaveTextContent(/^CV načteno: 2 dovednosti/)
  })

  it('announces reading and what was read in the one status region of the card', async () => {
    let respond = () => {}
    const answered = new Promise<void>((resolve) => (respond = resolve))
    server.use(
      http.post(api('/cv'), async () => {
        await answered
        return HttpResponse.json(cvUpload, { status: 201 })
      }),
    )
    const { user } = renderApp('/')
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()
    await pasteCv(user)
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('Čteme CV, obvykle do 10 s.')
    respond()
    await waitFor(() =>
      expect(status).toHaveTextContent('CV načteno: 2 dovednosti · 4 roky praxe · Brno · cs, en. Zkontrolujte a doplňte údaje níže.'),
    )
    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  it('keeps a CV read while the old one was still being deleted', async () => {
    const pending: (() => void)[] = []
    server.use(
      http.delete(
        api('/cv/:id'),
        () => new Promise<Response>((resolve) => pending.push(() => resolve(new HttpResponse(null, { status: 204 })))),
      ),
    )
    const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'nurse.txt' } })
    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    await user.click(screen.getByRole('button', { name: 'Smazat natrvalo' }))
    await pasteCv(user)
    await waitFor(() => expect(loadProfile().cvId).toBe(cvUpload.cv_id))

    // The delete asked for, and the replaced CV's delete after the new one was read.
    expect(pending).toHaveLength(2)
    for (const finish of pending) finish()
    // Nothing on the page changes when the deletes finish; give them time to land.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(loadProfile()).toMatchObject({ cvId: cvUpload.cv_id, cvName: 'Vložené CV' })
  })

  it('keeps the CV when deleting it fails', async () => {
    server.use(http.delete(api('/cv/:id'), () => new HttpResponse('Bad Gateway', { status: 502 })))
    const { user } = renderApp('/', { profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt' } })
    await user.click(screen.getByRole('button', { name: 'Smazat CV' }))
    await user.click(screen.getByRole('button', { name: 'Smazat natrvalo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/není dostupná/)
    expect(screen.getByText('nurse.txt')).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: 'c0ffee00-0000-4000-8000-000000000001' })
  })

  it('says when the service no longer has the CV', () => {
    renderApp('/', { profile: { cvId: null, cvName: 'nurse.txt', skills: ['cooking'] } })
    expect(screen.getByText(/nurse\.txt služba už neuchovává/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Odebrat cooking' })).toBeInTheDocument()
  })

  it('deletes the CV it replaces once the new one is read', async () => {
    const deleted: string[] = []
    server.use(
      http.delete(api('/cv/:id'), ({ params }) => {
        deleted.push(String(params.id))
        return HttpResponse.json({ detail: 'cv not found' }, { status: 404 })
      }),
    )
    const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'old.txt' } })
    await pasteCv(user)

    expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    await waitFor(() => expect(deleted).toEqual([OLD_CV_ID]))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: cvUpload.cv_id })
  })

  it('keeps the CV read after leaving the page while it was being read', async () => {
    let respond = () => {}
    const answered = new Promise<void>((resolve) => (respond = resolve))
    const deleted: string[] = []
    server.use(
      http.post(api('/cv'), async () => {
        await answered
        return HttpResponse.json(cvUpload, { status: 201 })
      }),
      http.delete(api('/cv/:id'), ({ params }) => {
        deleted.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user, router } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'old.txt' } })
    await pasteCv(user)
    expect(screen.getByRole('button', { name: 'Čtu CV…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeDisabled()

    await router.navigate('/matches')
    respond()
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: cvUpload.cv_id, cvName: 'Vložené CV' }))
    await waitFor(() => expect(deleted).toEqual([OLD_CV_ID]))
  })

  it('shows the API error and keeps the current CV when reading fails', async () => {
    server.use(http.post(api('/cv'), () => HttpResponse.json({ detail: 'the language model is not available', code: 'llm_unavailable' }, { status: 503 })))
    const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'old.txt' } })
    await pasteCv(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Jazykový model teď není dostupný.')
    expect(screen.getByText('old.txt')).toBeInTheDocument()
  })

  it('edits preferences with the keyboard and keeps them across visits', async () => {
    const { user, unmount } = renderApp('/')
    const workMode = screen.getByRole('group', { name: 'Způsob práce' })
    const remote = within(workMode).getByRole('button', { name: 'Na dálku' })
    expect(remote).toHaveAttribute('aria-pressed', 'true')
    remote.focus()
    await user.keyboard('{Enter}')
    expect(remote).toHaveAttribute('aria-pressed', 'false')

    await user.type(screen.getByLabelText('Přidat, co nechcete'), 'night shifts{Enter}')
    await user.type(screen.getByLabelText('Minimální měsíční mzda'), '-5')
    expect(screen.getByLabelText('Minimální měsíční mzda')).toHaveValue(0)
    unmount()

    renderApp('/')
    expect(within(screen.getByRole('group', { name: 'Způsob práce' })).getByRole('button', { name: 'Na dálku' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'Odebrat night shifts' })).toBeInTheDocument()
  })

  it("keeps must-haves and cities within the search API's limits", async () => {
    const nine = Array.from({ length: 9 }, (_, index) => `skill ${index}`)
    const { user } = renderApp('/', { profile: { mustHave: nine } })
    const mustHave = screen.getByLabelText('Přidat dovednost, nástroj nebo kvalifikaci, která musí být')
    await user.type(mustHave, `${'x'.repeat(60)}{Enter}`)
    expect(screen.getByRole('button', { name: `Odebrat ${'x'.repeat(50)}` })).toBeInTheDocument()
    expect(mustHave).toBeDisabled()
    expect(mustHave).toHaveAttribute('placeholder', 'Víc už přidat nejde (nejvýš 10)')
    expect(loadProfile().mustHave).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: 'Odebrat skill 0' }))
    expect(mustHave).toBeEnabled()

    await user.type(screen.getByLabelText('Přidat město'), `${'b'.repeat(120)}{Enter}`)
    expect(loadProfile().cities).toEqual(['b'.repeat(100)])
    expect(screen.getByLabelText('Bydliště')).toHaveAttribute('maxLength', '100')

    // A skill is sent with every chat question, so it keeps within the API's length.
    await user.type(screen.getByLabelText('Přidat dovednost nebo kvalifikaci'), `${'s'.repeat(70)}{Enter}`)
    expect(loadProfile().skills).toContain('s'.repeat(60))
  })

  it('links to the matches', async () => {
    const { user, router } = renderApp('/')
    await user.click(screen.getByRole('link', { name: /zobrazit shody/i }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/matches'))
  })

  it('asks for the captcha when a site key is configured and sends its token once', async () => {
    let issued = 0
    const turnstile: TurnstileApi = {
      render: vi.fn<TurnstileApi['render']>((_element, options) => {
        issued += 1
        const token = `token-${issued}`
        setTimeout(() => options.callback(token), 0)
        return `widget-${issued}`
      }),
      remove: vi.fn<TurnstileApi['remove']>(),
    }
    vi.stubGlobal('turnstile', turnstile)
    const tokens: (string | null)[] = []
    server.use(
      http.get(api('/auth/captcha'), () => HttpResponse.json({ turnstile_site_key: '0x4AAAAAAAtest' })),
      http.post(api('/cv'), ({ request }) => {
        tokens.push(request.headers.get('X-Turnstile-Token'))
        return HttpResponse.json({ detail: 'captcha was not accepted, try again', code: 'captcha_failed' }, { status: 403 })
      }),
    )
    const { user } = renderApp('/')
    await typeCv(user, CV_TEXT)
    const button = screen.getByRole('button', { name: 'Přečíst vložený text' })
    await waitFor(() => expect(button).toBeEnabled())
    expect(turnstile.render).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ sitekey: '0x4AAAAAAAtest' }))

    await user.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Ověření proti robotům neprošlo.')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst vložený text' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Přečíst vložený text' }))
    await waitFor(() => expect(tokens).toHaveLength(2))
    expect(new Set(tokens).size).toBe(2)
    expect(tokens.every((token) => token?.startsWith('token-'))).toBe(true)
  })

  it('keeps what was typed into the paste box while the pasted CV was read', async () => {
    let respond = () => {}
    const answered = new Promise<void>((resolve) => (respond = resolve))
    server.use(
      http.post(api('/cv'), async () => {
        await answered
        return HttpResponse.json(cvUpload, { status: 201 })
      }),
    )
    const { user } = renderApp('/')
    await pasteCv(user)
    await user.type(screen.getByLabelText('Text CV'), ' Also a forklift licence.')
    respond()
    expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    expect(screen.getByLabelText('Text CV')).toHaveValue(`${CV_TEXT} Also a forklift licence.`)
  })

  it('says the captcha failed when the widget refuses to render (a bad site key)', async () => {
    vi.stubGlobal('turnstile', {
      render: () => {
        throw new Error('Invalid sitekey')
      },
      remove: () => {},
    } satisfies TurnstileApi)
    server.use(http.get(api('/auth/captcha'), () => HttpResponse.json({ turnstile_site_key: 'bad key' })))
    const { user } = renderApp('/')
    await user.click(screen.getByText('Nemáte soubor? Vložit text'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ověření se nenačetlo.')
  })

  it('loads no captcha until a CV is on its way: a file picked or the paste box open', async () => {
    const turnstile: TurnstileApi = {
      render: vi.fn<TurnstileApi['render']>(() => 'widget'),
      remove: vi.fn<TurnstileApi['remove']>(),
    }
    vi.stubGlobal('turnstile', turnstile)
    let reads = 0
    server.use(
      http.get(api('/auth/captcha'), () => {
        reads += 1
        return HttpResponse.json({ turnstile_site_key: '0x4AAAAAAAtest' })
      }),
    )
    const { user } = renderApp('/')
    await waitFor(() => expect(reads).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(turnstile.render).not.toHaveBeenCalled()
    expect(screen.queryByText('Ověření proti robotům (Cloudflare)')).not.toBeInTheDocument()

    await user.upload(screen.getByLabelText('vyberte soubor'), new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' }))
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Odebrat cv.pdf' }))
    await waitFor(() => expect(turnstile.remove).toHaveBeenCalledWith('widget'))

    await user.click(screen.getByText('Nemáte soubor? Vložit text'))
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2))
  })

  it('waits for the site key before a CV can be sent', async () => {
    let respond = () => {}
    const loaded = new Promise<void>((resolve) => (respond = resolve))
    server.use(
      http.get(api('/auth/captcha'), async () => {
        await loaded
        return HttpResponse.json({ turnstile_site_key: '' })
      }),
    )
    const { user } = renderApp('/')
    await typeCv(user, CV_TEXT)
    expect(screen.getByRole('button', { name: 'Přečíst vložený text' })).toBeDisabled()
    respond()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst vložený text' })).toBeEnabled())
  })

  it('sends no captcha header without a site key', async () => {
    let header: string | null = 'unset'
    server.use(
      http.post(api('/cv'), ({ request }) => {
        header = request.headers.get('X-Turnstile-Token')
        return HttpResponse.json(cvUpload, { status: 201 })
      }),
    )
    const { user } = renderApp('/')
    await pasteCv(user)
    expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    expect(header).toBeNull()
  })

  describe('CV file', () => {
    const pdf = (name = 'nurse.pdf', size?: number) => {
      const file = new File(['%PDF-1.7 a CV'], name, { type: 'application/pdf' })
      if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
      return file
    }
    const dropZone = () => {
      const zone = screen.getByText('Přetáhněte CV sem nebo').parentElement
      if (!zone) throw new Error('no drop zone')
      return zone
    }
    const drop = (file: File) => fireEvent.drop(dropZone(), { dataTransfer: { files: [file], types: ['Files'] } })

    it('uploads the picked file, names the CV after it and deletes the one it replaces', async () => {
      const sent: string[] = []
      const deleted: string[] = []
      server.use(
        http.post(api('/cv/file'), async ({ request }) => {
          sent.push(await request.text())
          return HttpResponse.json(cvFileUpload, { status: 201 })
        }),
        http.delete(api('/cv/:id'), ({ params }) => {
          deleted.push(String(params.id))
          return new HttpResponse(null, { status: 204 })
        }),
      )
      const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'old.txt' } })
      const read = screen.getByRole('button', { name: 'Přečíst CV' })
      expect(read).toBeDisabled()

      await user.upload(screen.getByLabelText('vyberte soubor'), pdf('Nurse CV.pdf', 120_000))
      expect(screen.getByText('Nurse CV.pdf')).toBeInTheDocument()
      expect(screen.getByText('PDF · 118 kB')).toBeInTheDocument()
      expect(screen.getByText('old.txt')).toBeInTheDocument()
      await waitFor(() => expect(read).toBeEnabled())
      await user.click(read)

      expect(await screen.findByText('nurse.pdf')).toBeInTheDocument()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toContain('name="file"; filename="Nurse CV.pdf"')
      expect(screen.queryByText('Nurse CV.pdf')).not.toBeInTheDocument()
      expect(loadProfile()).toMatchObject({ cvId: cvFileUpload.cv_id, cvName: 'nurse.pdf', skills: ['patient care', 'first aid'] })
      await waitFor(() => expect(deleted).toEqual([OLD_CV_ID]))
    })

    it('reads a dropped file, and keeps the file name when the API gives none', async () => {
      server.use(http.post(api('/cv/file'), () => HttpResponse.json(cvUpload, { status: 201 })))
      const { user } = renderApp('/')
      drop(new File(['# Jana\nNurse'], 'cv.md'))
      expect(screen.getByText('Markdown · 12 B')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))
      await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: cvUpload.cv_id, cvName: 'cv.md' }))
    })

    it('says Reading… while the file is read', async () => {
      let respond = () => {}
      const answered = new Promise<void>((resolve) => (respond = resolve))
      server.use(
        http.post(api('/cv/file'), async () => {
          await answered
          return HttpResponse.json(cvFileUpload, { status: 201 })
        }),
      )
      const { user } = renderApp('/')
      await user.upload(screen.getByLabelText('vyberte soubor'), pdf())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))
      expect(screen.getByRole('button', { name: 'Čtu CV…' })).toBeDisabled()
      expect(screen.getByLabelText('vyberte soubor')).toBeDisabled()
      respond()
      expect(await screen.findByRole('button', { name: 'Přečíst CV' })).toBeDisabled()
    })

    it('takes a file dragged in while one is read, and one dropped beside the zone, from the browser', async () => {
      let respond = () => {}
      const answered = new Promise<void>((resolve) => (respond = resolve))
      server.use(
        http.post(api('/cv/file'), async () => {
          await answered
          return HttpResponse.json(cvFileUpload, { status: 201 })
        }),
      )
      const { user } = renderApp('/')
      await user.upload(screen.getByLabelText('vyberte soubor'), pdf('mine.pdf'))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))
      expect(screen.getByRole('button', { name: 'Čtu CV…' })).toBeDisabled()

      // fireEvent returns false when the default (opening the file in the tab) was prevented.
      const files = { files: [pdf('other.pdf')], types: ['Files'], dropEffect: 'copy' }
      const over = { ...files }
      expect(fireEvent.dragOver(dropZone(), { dataTransfer: over })).toBe(false)
      expect(over.dropEffect).toBe('none')
      expect(fireEvent.drop(dropZone(), { dataTransfer: files })).toBe(false)
      const heading = screen.getByRole('heading', { level: 1 })
      expect(fireEvent.dragOver(heading, { dataTransfer: { ...files } })).toBe(false)
      expect(fireEvent.drop(heading, { dataTransfer: files })).toBe(false)
      // Dragged text is not a file: the page leaves it to the browser.
      expect(fireEvent.dragOver(heading, { dataTransfer: { types: ['text/plain'] } })).toBe(true)

      respond()
      // The CV read is the one picked first, under the name the API gave it.
      expect(await screen.findByText('nurse.pdf')).toBeInTheDocument()
      expect(screen.queryByText('mine.pdf')).not.toBeInTheDocument()
      expect(screen.queryByText('other.pdf')).not.toBeInTheDocument()
    })

    it('refuses files of other types or over 5 MB without sending them, until a good one comes', async () => {
      let posts = 0
      server.use(
        http.post(api('/cv/file'), () => {
          posts += 1
          return HttpResponse.json(cvFileUpload, { status: 201 })
        }),
      )
      const { user } = renderApp('/')
      drop(new File(['x'], 'cv.odt'))
      expect(await screen.findByRole('alert')).toHaveTextContent('Tento typ souboru neumíme přečíst.')
      expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeDisabled()

      await user.upload(screen.getByLabelText('vyberte soubor'), pdf('big.pdf', 5 * 1024 * 1024 + 1))
      expect(screen.getByRole('alert')).toHaveTextContent('Soubor je větší než 4,9 MB.')
      expect(screen.queryByText('big.pdf')).not.toBeInTheDocument()

      await user.upload(screen.getByLabelText('vyberte soubor'), pdf())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(posts).toBe(0)
    })

    it.each([
      [413, 'payload_too_large', 'Soubor je větší než 4,9 MB.'],
      [415, 'unsupported_file_type', 'Tento typ souboru neumíme přečíst.'],
    ])('explains a %i from the API', async (status, code, message) => {
      server.use(http.post(api('/cv/file'), () => HttpResponse.json({ detail: 'refused', code }, { status })))
      const { user } = renderApp('/', { profile: { cvId: OLD_CV_ID, cvName: 'old.txt' } })
      await user.upload(screen.getByLabelText('vyberte soubor'), pdf())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByText('old.txt')).toBeInTheDocument()
    })

    it('opens the paste section when no text could be read from the file', async () => {
      server.use(
        http.post(api('/cv/file'), () =>
          HttpResponse.json({ detail: 'no text in this file', code: 'cv_unreadable' }, { status: 422 }),
        ),
      )
      const { user } = renderApp('/')
      const details = screen.getByText('Nemáte soubor? Vložit text').closest('details')
      expect(details).not.toHaveAttribute('open')
      await user.upload(screen.getByLabelText('vyberte soubor'), pdf('scan.pdf'))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Vložte prosím text CV.')
      expect(details).toHaveAttribute('open')
      await user.type(screen.getByLabelText('Text CV'), CV_TEXT)
      await user.click(screen.getByRole('button', { name: 'Přečíst vložený text' }))
      expect(await screen.findByText('Vložené CV')).toBeInTheDocument()
    })

    it('sends the captcha token with the file', async () => {
      const turnstile: TurnstileApi = {
        render: vi.fn<TurnstileApi['render']>((_element, options) => {
          setTimeout(() => options.callback('file-token'), 0)
          return 'widget'
        }),
        remove: vi.fn<TurnstileApi['remove']>(),
      }
      vi.stubGlobal('turnstile', turnstile)
      let header: string | null = null
      server.use(
        http.get(api('/auth/captcha'), () => HttpResponse.json({ turnstile_site_key: '0x4AAAAAAAtest' })),
        http.post(api('/cv/file'), ({ request }) => {
          header = request.headers.get('X-Turnstile-Token')
          return HttpResponse.json(cvFileUpload, { status: 201 })
        }),
      )
      const { user } = renderApp('/')
      await user.upload(screen.getByLabelText('vyberte soubor'), pdf())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Přečíst CV' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Přečíst CV' }))
      // The request itself: 'nurse.pdf' is also the picked file's name, whose pill the saved CV
      // replaces, so finding it says nothing about the upload.
      await waitFor(() => expect(header).toBe('file-token'))
    })
  })
})

describe('ProfilePage sections', () => {
  it('shows every section open under a plain heading on a wide screen', () => {
    renderApp('/', { profile: { cities: ['Brno'] } })
    expect(screen.getByRole('heading', { level: 2, name: 'Kde a jak' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kde a jak' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Způsob práce' })).toBeVisible()
    expect(screen.getByLabelText('Minimální měsíční mzda')).toBeVisible()
  })

  describe('on a phone', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === NARROW,
        addEventListener: () => {},
        removeEventListener: () => {},
      }))
    })

    it('folds them into an accordion: a section with nothing filled in open, a filled one closed', async () => {
      const { user } = renderApp('/', { profile: { cities: ['Brno'] } })
      const where = screen.getByRole('button', { name: 'Kde a jak' })
      const needs = screen.getByRole('button', { name: 'Priority' })
      expect(screen.getByRole('region', { name: 'Kde a jak' })).toContainElement(where)
      expect(where).toHaveAttribute('aria-expanded', 'false')
      expect(needs).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('button', { name: 'Minimální mzda' })).toHaveAttribute('aria-expanded', 'true')
      const whereBody = document.getElementById(where.getAttribute('aria-controls') ?? '')
      expect(whereBody).not.toBeVisible()
      expect(screen.getByLabelText('Přidat dovednost, nástroj nebo kvalifikaci, která musí být')).toBeVisible()

      await user.click(where)
      expect(where).toHaveAttribute('aria-expanded', 'true')
      expect(whereBody).toBeVisible()
      expect(whereBody).toContainElement(screen.getByRole('group', { name: 'Způsob práce' }))
      await user.click(needs)
      expect(needs).toHaveAttribute('aria-expanded', 'false')
      expect(document.getElementById(needs.getAttribute('aria-controls') ?? '')).not.toBeVisible()
    })

    it('keeps a section open while the user fills it in', async () => {
      const { user } = renderApp('/')
      await user.type(screen.getByLabelText('Minimální měsíční mzda'), '30000')
      expect(screen.getByRole('button', { name: 'Minimální mzda' })).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByLabelText('Minimální měsíční mzda')).toHaveValue(30000)
    })

    it('keeps what the user opened and closed for the session', async () => {
      const first = renderApp('/', { profile: { cities: ['Brno'] } })
      await first.user.click(screen.getByRole('button', { name: 'Kde a jak' }))
      await first.user.click(screen.getByRole('button', { name: 'Priority' }))
      first.unmount()

      renderApp('/')
      expect(screen.getByRole('button', { name: 'Kde a jak' })).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('button', { name: 'Priority' })).toHaveAttribute('aria-expanded', 'false')
      expect(screen.getByRole('button', { name: 'Minimální mzda' })).toHaveAttribute('aria-expanded', 'true')
    })
  })
})
