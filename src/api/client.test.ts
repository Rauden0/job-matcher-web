import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cvFileUpload, cvUpload, ownCvs, providers, searchHits, signedIn } from '@/test/fixtures'
import { api, server } from '@/test/server'
import { sseFrame, sseResponse } from '@/test/sse'
import {
  deleteAccount,
  deleteCv,
  getAuthProviders,
  getCaptchaSiteKey,
  getJob,
  getSession,
  listOwnCvs,
  loginUrl,
  logout,
  onSessionEnded,
  searchJobs,
  streamChat,
  uploadCv,
  uploadCvFile,
} from './client'
import { ApiError, isAbortError } from './errors'
import { charCount, clip, type ChatEvent, type ChatRequest } from './schemas'
import { MAX_LINE_CHARS } from './sse'

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('expected the promise to reject')
}

async function collect(stream: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const events: ChatEvent[] = []
  for await (const event of stream) events.push(event)
  return events
}

const chatRequest: ChatRequest = {
  message: 'Which jobs fit me?',
  cv_id: null,
  history: [],
  profile: { skills: ['first aid'], must_have: [], deal_breakers: ['night shifts'] },
}

describe('searchJobs', () => {
  it('sends repeated list parameters and returns validated hits', async () => {
    let url: URL | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        url = new URL(request.url)
        return HttpResponse.json(searchHits)
      }),
    )
    const hits = await searchJobs({ q: 'nurse', remote_policy: ['onsite', 'hybrid'], seniority: ['junior'], city: 'Brno', k: 5 })
    expect(hits).toEqual(searchHits)
    expect(url?.searchParams.get('q')).toBe('nurse')
    expect(url?.searchParams.getAll('remote_policy')).toEqual(['onsite', 'hybrid'])
    expect(url?.searchParams.getAll('seniority')).toEqual(['junior'])
    expect(url?.searchParams.get('city')).toBe('Brno')
    expect(url?.searchParams.get('k')).toBe('5')
    expect(url?.searchParams.has('tech')).toBe(false)
    expect(url?.searchParams.has('cv_id')).toBe(false)
    expect(url?.searchParams.has('exclude')).toBe(false)
  })

  it('sends each deal-breaker as an exclude parameter', async () => {
    let url: URL | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        url = new URL(request.url)
        return HttpResponse.json(searchHits)
      }),
    )
    await searchJobs({ q: 'nurse', exclude: ['noční směny', 'call centrum'] })
    expect(url?.searchParams.getAll('exclude')).toEqual(['noční směny', 'call centrum'])
  })

  it('sends the CV id when there is one', async () => {
    let url: URL | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        url = new URL(request.url)
        return HttpResponse.json(searchHits)
      }),
    )
    await searchJobs({ q: 'nurse', cv_id: '3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11' })
    expect(url?.searchParams.get('cv_id')).toBe('3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11')
  })

  it('rejects a response that does not match the schema', async () => {
    server.use(http.get(api('/jobs/search'), () => HttpResponse.json([{ job_id: 'one' }])))
    const error = await rejection(searchJobs({ q: 'nurse' }))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'invalid_response' })
  })

  it('rejects a body that is not JSON, such as a proxy error page', async () => {
    server.use(http.get(api('/jobs/search'), () => HttpResponse.text('<html>oops</html>')))
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({ kind: 'invalid_response' })
  })

  it('keeps the messages of a FastAPI validation error as the detail, not the message', async () => {
    server.use(
      http.get(api('/jobs/search'), () =>
        HttpResponse.json(
          { detail: [{ loc: ['query', 'q'], msg: 'String should have at least 2 characters', type: 'string_too_short' }] },
          { status: 422 },
        ),
      ),
    )
    const error = await rejection(searchJobs({ q: 'x' }))
    expect(error).toMatchObject({
      kind: 'http',
      status: 422,
      detail: 'String should have at least 2 characters',
      message: 'Server požadavek odmítl jako neplatný. Zkontrolujte zadání a zkuste to znovu.',
    })
  })

  it('turns a network failure into a network ApiError', async () => {
    server.use(http.get(api('/jobs/search'), () => HttpResponse.error()))
    const error = await rejection(searchJobs({ q: 'nurse' }))
    expect(error).toMatchObject({ kind: 'network', message: expect.stringMatching(/server je nedostupný/i) })
  })

  it('explains a 502 from the proxy', async () => {
    server.use(http.get(api('/jobs/search'), () => new HttpResponse('Bad Gateway', { status: 502 })))
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({
      status: 502,
      message: expect.stringMatching(/není dostupná/i),
    })
  })

  it('passes an abort through as an AbortError, not an ApiError', async () => {
    const controller = new AbortController()
    controller.abort()
    const error = await rejection(searchJobs({ q: 'nurse' }, controller.signal))
    expect(isAbortError(error)).toBe(true)
  })
})

describe('getJob', () => {
  it('never shows the API detail of a 404', async () => {
    expect(await rejection(getJob(999))).toMatchObject({
      kind: 'http',
      status: 404,
      detail: 'job not found',
      message: 'To, co hledáte, už neexistuje.',
    })
  })
})

describe('uploadCv', () => {
  it('posts the text as JSON', async () => {
    let body: unknown
    server.use(
      http.post(api('/cv'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(cvUpload, { status: 201 })
      }),
    )
    await expect(uploadCv('my cv')).resolves.toEqual(cvUpload)
    expect(body).toEqual({ text: 'my cv' })
  })

  it('rejects a CV id that is not a UUID', async () => {
    server.use(http.post(api('/cv'), () => HttpResponse.json({ ...cvUpload, cv_id: 'cv-1' }, { status: 201 })))
    expect(await rejection(uploadCv('my cv'))).toMatchObject({ kind: 'invalid_response' })
  })
})

describe('uploadCvFile', () => {
  it('posts the file as multipart field "file", with the captcha token and no JSON type', async () => {
    // Read as text: undici cannot parse multipart into files under jsdom.
    let body = ''
    let headers: Headers | undefined
    server.use(
      http.post(api('/cv/file'), async ({ request }) => {
        headers = request.headers
        body = await request.text()
        return HttpResponse.json(cvFileUpload, { status: 201 })
      }),
    )
    const file = new File(['%PDF-1.7 cv'], 'nurse.pdf', { type: 'application/pdf' })
    await expect(uploadCvFile(file, undefined, 'token-1')).resolves.toEqual(cvFileUpload)
    expect(body).toContain('Content-Disposition: form-data; name="file"; filename="nurse.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.7 cv\r\n')
    expect(headers?.get('X-Turnstile-Token')).toBe('token-1')
    expect(headers?.get('Content-Type')).toMatch(/^multipart\/form-data; boundary=/)
  })

  it('accepts a response without source_file', async () => {
    server.use(http.post(api('/cv/file'), () => HttpResponse.json(cvUpload, { status: 201 })))
    await expect(uploadCvFile(new File(['x'], 'cv.txt'))).resolves.toEqual(cvUpload)
  })

  it('keeps the code of an unreadable file', async () => {
    server.use(
      http.post(api('/cv/file'), () =>
        HttpResponse.json({ detail: 'no text found, paste it instead', code: 'cv_unreadable' }, { status: 422 }),
      ),
    )
    expect(await rejection(uploadCvFile(new File(['x'], 'scan.pdf')))).toMatchObject({ status: 422, code: 'cv_unreadable' })
  })
})

describe('sign-in', () => {
  it('reads providers, the session and own CVs', async () => {
    server.use(
      http.get(api('/auth/providers'), () => HttpResponse.json(providers)),
      http.get(api('/auth/me'), () => HttpResponse.json({ ...signedIn, extra: 1 })),
      http.get(api('/cv'), () => HttpResponse.json(ownCvs)),
    )
    await expect(getAuthProviders()).resolves.toEqual(providers)
    await expect(getSession()).resolves.toEqual(signedIn)
    await expect(listOwnCvs()).resolves.toEqual(ownCvs)
  })

  it('reads an anonymous session, and a signed-in one without email or avatar', async () => {
    await expect(getSession()).resolves.toEqual({ authenticated: false })
    server.use(http.get(api('/auth/me'), () => HttpResponse.json({ authenticated: true, provider: 'github', name: 'jn' })))
    await expect(getSession()).resolves.toEqual({ authenticated: true, provider: 'github', name: 'jn', email: null, avatar_url: null })
  })

  it('builds the login URL with a same-site next path only', () => {
    const login = (next: string) => new URL(loginUrl('google', next))
    expect(login('/matches').pathname).toBe('/api/auth/login/google')
    expect(login('/matches').searchParams.get('next')).toBe('/matches')
    expect(login('/assistant?x=1').searchParams.get('next')).toBe('/assistant?x=1')
    for (const bad of ['//evil.test/x', '/\\evil.test', 'https://evil.test', 'matches']) {
      expect(login(bad).searchParams.get('next')).toBe('/')
    }
  })

  it('logs out with a JSON POST and deletes the account with DELETE', async () => {
    const seen: string[] = []
    server.use(
      http.post(api('/auth/logout'), ({ request }) => {
        seen.push(`POST ${request.headers.get('Content-Type')}`)
        return new HttpResponse(null, { status: 204 })
      }),
      http.delete(api('/auth/me'), () => {
        seen.push('DELETE')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await logout()
    await deleteAccount()
    expect(seen).toEqual(['POST application/json', 'DELETE'])
  })
})

describe('getCaptchaSiteKey', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const publish = (body: Record<string, string>, status = 200) =>
    server.use(http.get(api('/auth/captcha'), () => HttpResponse.json(body, { status })))

  it('reads the site key the API publishes, which wins over the development one', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'dev-key')
    publish({ turnstile_site_key: '0x4AAAAAAAtest' })
    await expect(getCaptchaSiteKey()).resolves.toBe('0x4AAAAAAAtest')
  })

  it('is empty when the API asks for no captcha', async () => {
    publish({ turnstile_site_key: '' })
    await expect(getCaptchaSiteKey()).resolves.toBe('')
  })

  it.each([
    ['publishes none', () => publish({ turnstile_site_key: '' })],
    ['fails', () => publish({ detail: 'boom', code: 'internal_error' }, 500)],
    ['answers something else', () => publish({ turnstileSiteKey: 'old-shape' })],
    ['cannot be reached', () => server.use(http.get(api('/auth/captcha'), () => HttpResponse.error()))],
  ])('falls back to the development key when the API %s', async (_case, answer) => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'dev-key')
    answer()
    await expect(getCaptchaSiteKey()).resolves.toBe('dev-key')
  })

  it('passes an abort through', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(isAbortError(await rejection(getCaptchaSiteKey(controller.signal)))).toBe(true)
  })
})

describe('a sign-in that ended', () => {
  const ended = { detail: 'this sign-in has ended', code: 'session_ended' }

  it('is worded in Czech and tells whoever listens, until they stop', async () => {
    const heard = vi.fn<() => void>()
    const stop = onSessionEnded(heard)
    server.use(http.get(api('/cv'), () => HttpResponse.json(ended, { status: 401 })))
    expect(await rejection(listOwnCvs())).toMatchObject({
      status: 401,
      code: 'session_ended',
      message: 'Vaše přihlášení mezitím skončilo. Přihlaste se znovu a zkuste to ještě jednou.',
    })
    expect(heard).toHaveBeenCalledTimes(1)

    stop()
    await rejection(listOwnCvs())
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('is told before a chat stream starts, and no other refusal is', async () => {
    const heard = vi.fn<() => void>()
    const stop = onSessionEnded(heard)
    try {
      server.use(http.post(api('/chat'), () => HttpResponse.json(ended, { status: 401 })))
      expect(await rejection(collect(streamChat(chatRequest)))).toMatchObject({ code: 'session_ended' })
      server.use(http.get(api('/cv'), () => HttpResponse.json({ detail: 'no', code: 'unauthenticated' }, { status: 401 })))
      await rejection(listOwnCvs())
      expect(heard).toHaveBeenCalledTimes(1)
    } finally {
      stop()
    }
  })
})

describe('deleteCv', () => {
  it('sends DELETE for the id and treats a missing CV as deleted', async () => {
    const seen: string[] = []
    server.use(
      http.delete(api('/cv/:id'), ({ request, params }) => {
        seen.push(`${request.method} ${String(params.id)}`)
        return params.id === 'gone'
          ? HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })
          : new HttpResponse(null, { status: 204 })
      }),
    )
    await expect(deleteCv('cv-1')).resolves.toBeUndefined()
    await expect(deleteCv('gone')).resolves.toBeUndefined()
    expect(seen).toEqual(['DELETE cv-1', 'DELETE gone'])
  })

  it('rejects other failures', async () => {
    server.use(
      http.delete(api('/cv/:id'), () =>
        HttpResponse.json({ detail: 'rate limited', code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '5' } }),
      ),
    )
    expect(await rejection(deleteCv('cv-1'))).toMatchObject({ status: 429, message: 'Příliš mnoho požadavků. Zkuste to znovu za 5 s.' })
  })
})

describe('streamChat', () => {
  it('yields events in order from a stream chunked mid-frame', async () => {
    const text =
      sseFrame('tool_call', { name: 'search_jobs', input: { q: 'nurse' } }) +
      sseFrame('tool_result', { name: 'search_jobs', is_error: false, count: 3 }) +
      sseFrame('answer', { text: 'Three jobs fit.', unverified_urls: [] })
    const chunks = [text.slice(0, 7), text.slice(7, 60), text.slice(60, 61), text.slice(61)]
    let body: unknown
    server.use(
      http.post(api('/chat'), async ({ request }) => {
        body = await request.json()
        return sseResponse(chunks, { delayMs: 1 })
      }),
    )

    expect(await collect(streamChat(chatRequest))).toEqual([
      { type: 'tool_call', name: 'search_jobs', input: { q: 'nurse' } },
      { type: 'tool_result', name: 'search_jobs', is_error: false, count: 3 },
      { type: 'answer', text: 'Three jobs fit.', unverified_urls: [], cited_jobs: [] },
    ])
    expect(body).toEqual(chatRequest)
  })

  it('yields the jobs an answer cites, and none when the API sends them malformed', async () => {
    const job = { url: 'https://example.test/jobs/1', title: 'Nurse, surgical ward', company: 'Brno University Hospital' }
    server.use(
      http.post(api('/chat'), () =>
        sseResponse([sseFrame('answer', { text: `See ${job.url}`, unverified_urls: [], cited_jobs: [job, { url: 'x', title: 'no company' }] })]),
      ),
    )
    expect(await collect(streamChat(chatRequest))).toEqual([
      { type: 'answer', text: `See ${job.url}`, unverified_urls: [], cited_jobs: [job, { url: 'x', title: 'no company', company: '' }] },
    ])
    server.use(http.post(api('/chat'), () => sseResponse([sseFrame('answer', { text: 'Done.', cited_jobs: [{ title: 1 }] })])))
    expect(await collect(streamChat(chatRequest))).toEqual([{ type: 'answer', text: 'Done.', unverified_urls: [], cited_jobs: [] }])
  })

  it('skips unknown events and malformed frames', async () => {
    server.use(
      http.post(api('/chat'), () =>
        sseResponse([
          sseFrame('progress', { percent: 50 }),
          'event: tool_call\ndata: {not json\n\n',
          sseFrame('tool_result', { name: 'x' }),
          sseFrame('answer', { text: 'Done.' }),
        ]),
      ),
    )
    expect(await collect(streamChat(chatRequest))).toEqual([{ type: 'answer', text: 'Done.', unverified_urls: [], cited_jobs: [] }])
  })

  it('yields an error event from the agent with its code, without the English text', async () => {
    server.use(
      http.post(api('/chat'), () =>
        sseResponse([sseFrame('error', { code: 'refused', message: 'The assistant declined to answer this question.' })]),
      ),
    )
    expect(await collect(streamChat(chatRequest))).toEqual([{ type: 'error', code: 'refused' }])
  })

  it('still yields an error event whose code it does not know', async () => {
    server.use(http.post(api('/chat'), () => sseResponse([sseFrame('error', { code: 'overheated', message: 'hot' })])))
    expect(await collect(streamChat(chatRequest))).toEqual([{ type: 'error' }])
  })

  it('throws when the stream ends before an answer', async () => {
    server.use(
      http.post(api('/chat'), () => sseResponse([sseFrame('tool_call', { name: 'search_jobs', input: {} })])),
    )
    const events: ChatEvent[] = []
    const error = await rejection(
      (async () => {
        for await (const event of streamChat(chatRequest)) events.push(event)
      })(),
    )
    expect(events).toHaveLength(1)
    expect(error).toMatchObject({ kind: 'incomplete', requestId: null })
  })

  it('throws an http ApiError with Retry-After before the stream starts', async () => {
    server.use(
      http.post(api('/chat'), () =>
        HttpResponse.json({ detail: 'too many chats' }, { status: 429, headers: { 'Retry-After': '30' } }),
      ),
    )
    const error = await rejection(collect(streamChat(chatRequest)))
    expect(error).toMatchObject({ kind: 'http', status: 429, retryAfterSeconds: 30, detail: 'too many chats' })
    expect(error).toHaveProperty('message', 'Příliš mnoho požadavků. Zkuste to znovu za 30 s.')
  })

  it('stops with an AbortError when aborted mid-stream', async () => {
    let release = () => {}
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.post(api('/chat'), () =>
        sseResponse([sseFrame('tool_call', { name: 'search_jobs', input: {} })], { holdOpen }),
      ),
    )
    const controller = new AbortController()
    const events: ChatEvent[] = []
    const error = await rejection(
      (async () => {
        for await (const event of streamChat(chatRequest, controller.signal)) {
          events.push(event)
          controller.abort()
        }
      })(),
    )
    release()
    expect(events).toHaveLength(1)
    expect(isAbortError(error)).toBe(true)
  })
})

describe('error contract', () => {
  const failWith = (status: number, body: Record<string, string>, headers: Record<string, string> = {}) =>
    server.use(http.get(api('/jobs/search'), () => HttpResponse.json(body, { status, headers })))

  it('sends the session cookie with every request', async () => {
    let credentials: RequestCredentials | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        credentials = request.credentials
        return HttpResponse.json(searchHits)
      }),
    )
    await searchJobs({ q: 'nurse' })
    expect(credentials).toBe('same-origin')
  })

  it('keeps the code and explains a busy server with its Retry-After', async () => {
    failWith(503, { detail: 'server busy', code: 'server_busy', request_id: 'r1' }, { 'Retry-After': '90' })
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({
      status: 503,
      code: 'server_busy',
      retryAfterSeconds: 90,
      message: 'Server je teď přetížený. Zkuste to znovu za 2 min.',
    })
  })

  it('reads Retry-After given as an HTTP date', async () => {
    const at = new Date(Date.now() + 45_000).toUTCString()
    failWith(429, { detail: 'rate limited', code: 'rate_limited' }, { 'Retry-After': at })
    const error = await rejection(searchJobs({ q: 'nurse' }))
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: expect.any(Number) })
    expect(error).toHaveProperty('message', expect.stringMatching(/^Příliš mnoho požadavků\. Zkuste to znovu za 4\d s\.$/))
  })

  it('keeps the request id nginx and the API answer with, from the header or the body', async () => {
    failWith(500, { detail: 'boom', code: 'internal_error', request_id: 'from-body' }, { 'X-Request-ID': '0123456789abcdef0123456789abcdef' })
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({ requestId: '0123456789abcdef0123456789abcdef' })
    failWith(500, { detail: 'boom', code: 'internal_error', request_id: 'from-body' })
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({ requestId: 'from-body' })
    server.use(http.get(api('/jobs/1'), () => new HttpResponse('<html>502</html>', { status: 502, headers: { 'X-Request-ID': '0123456789abcdef0123456789abcdef' } })))
    expect(await rejection(getJob(1))).toMatchObject({ status: 502, requestId: '0123456789abcdef0123456789abcdef' })
  })

  it('keeps no request id that is not one', async () => {
    failWith(500, { detail: 'boom', request_id: 'has spaces <b>' }, { 'X-Request-ID': 'x'.repeat(65) })
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({ requestId: null })
  })

  it('does not show server-side details of a 5xx', async () => {
    failWith(500, { detail: 'psycopg.OperationalError at db:5432', code: 'internal_error' })
    expect(await rejection(searchJobs({ q: 'nurse' }))).toHaveProperty(
      'message',
      'Ve službě nastala chyba. Zkuste to později.',
    )
  })

  it.each([
    [401, { detail: 'not authenticated', code: 'unauthenticated' }, 'Na tohle se musíte přihlásit.'],
    [403, { detail: 'cross-site request', code: 'csrf_rejected' }, 'Požadavek byl zablokován jako podezřelý. Načtěte stránku znovu a zkuste to ještě jednou.'],
    [403, { detail: 'complete the captcha first', code: 'captcha_failed' }, 'Ověření proti robotům neprošlo. Dokončete ho a zkuste to znovu.'],
    [413, { detail: 'request body too large', code: 'payload_too_large' }, 'Tohle je moc velké na odeslání. Zkraťte to a zkuste to znovu.'],
    [403, { detail: 'nope', code: 'something_new' }, 'Na tohle nemáte oprávnění.'],
    [404, { detail: 'job 7 not found', code: 'not_found' }, 'To, co hledáte, už neexistuje.'],
    [503, { detail: 'too many files', code: 'server_busy' }, 'Server je teď přetížený. Zkuste to za chvíli.'],
    [503, { detail: 'monthly LLM budget exhausted', code: 'budget_exhausted' }, 'Asistent vyčerpal svůj rozpočet na tento měsíc. Zkuste to příští měsíc.'],
  ])('explains a %i (%o)', async (status, body, message) => {
    failWith(status, body)
    expect(await rejection(searchJobs({ q: 'nurse' }))).toMatchObject({ status, message })
  })

  it('explains the HTML 413 page nginx sends', async () => {
    server.use(http.post(api('/cv'), () => new HttpResponse('<html>413</html>', { status: 413 })))
    expect(await rejection(uploadCv('x'.repeat(60)))).toHaveProperty(
      'message',
      'Tohle je moc velké na odeslání. Zkraťte to a zkuste to znovu.',
    )
  })
})

describe('streamChat closing early', () => {
  it('cancels the response body when the caller stops reading', async () => {
    let cancelled = false
    server.use(
      http.post(
        api('/chat'),
        () =>
          new HttpResponse(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(sseFrame('tool_call', { name: 'search_jobs', input: {} })))
              },
              cancel() {
                cancelled = true
              },
            }),
            { headers: { 'Content-Type': 'text/event-stream' } },
          ),
      ),
    )
    for await (const event of streamChat(chatRequest)) {
      expect(event.type).toBe('tool_call')
      break
    }
    await vi.waitFor(() => expect(cancelled).toBe(true))
  })

  it('turns a connection cut mid-answer into a network ApiError, after the events that came', async () => {
    // MSW ends an errored body quietly; a browser's fetch rejects the read, as this one does.
    const cut = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sseFrame('tool_call', { name: 'search_jobs', input: {} })))
        setTimeout(() => controller.error(new TypeError('network error')), 10)
      },
    })
    vi.stubGlobal(
      'fetch',
      async () => new Response(cut, { headers: { 'Content-Type': 'text/event-stream', 'X-Request-ID': 'cut-1' } }),
    )
    const events: ChatEvent[] = []
    const error = await rejection(
      (async () => {
        for await (const event of streamChat(chatRequest)) events.push(event)
      })(),
    )
    expect(events.map((event) => event.type)).toEqual(['tool_call'])
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'network', requestId: 'cut-1' })
    expect(error).toHaveProperty('message', 'Spojení se během odpovědi přerušilo. Zkontrolujte připojení a zeptejte se znovu.')
  })

  it('gives up on a line longer than the parser accepts', async () => {
    server.use(http.post(api('/chat'), () => sseResponse(['data: ', 'x'.repeat(MAX_LINE_CHARS + 1)])))
    expect(await rejection(collect(streamChat(chatRequest)))).toMatchObject({ kind: 'invalid_response' })
  })
})

describe('charCount and clip', () => {
  it('counts an emoji as the one character the API counts', () => {
    expect(charCount('')).toBe(0)
    expect(charCount('žena')).toBe(4)
    expect(charCount('a😀')).toBe(2)
  })

  it('cuts to the limit in those characters, never through one', () => {
    expect(clip('abcdef', 4)).toBe('abcd')
    expect(clip('abc', 4)).toBe('abc')
    // "😀" is two UTF-16 units and one character.
    expect(clip('abc😀', 4)).toBe('abc😀')
    expect(clip('abc😀x', 4)).toBe('abc😀')
    expect(clip('😀😀😀', 2)).toBe('😀😀')
  })
})
