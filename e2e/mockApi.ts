import type { Page, Route } from '@playwright/test'
import type { AuthProvider, SignedInUser } from '../src/api/schemas'
import { cvFileUpload, cvUpload, jobDetail, ownCvs, searchHits, signedIn } from '../src/test/fixtures'

export const sseFrame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

export interface MockApi {
  chatBodies: unknown[]
  searchQueries: URLSearchParams[]
  /** The multipart bodies sent to POST /cv/file, as text. */
  cvFiles: string[]
  /** The X-Turnstile-Token of each CV sent (POST /cv and /cv/file), null when there was none. */
  captchaTokens: (string | null)[]
  /** Each sign-in started: provider and `next`. */
  logins: { provider: string; next: string | null }[]
}

interface MockOptions {
  chat?: string[]
  /** Sign-in providers the API offers; none by default. */
  providers?: AuthProvider[]
  /** Signed in from the start; otherwise only after a sign-in through /api/auth/login. */
  user?: SignedInUser | null
  /** The Turnstile site key the API publishes; none (no captcha) by default. */
  captchaSiteKey?: string
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/**
 * Answers every /api request in the browser. Playwright cannot stream a fulfilled body, so the
 * chat's events arrive in one response; chunked delivery is covered by the unit tests. A sign-in
 * goes straight back to `next`, as the API does once the provider sent the user back.
 */
export async function mockApi(
  page: Page,
  { chat, providers = [], user = null, captchaSiteKey = '' }: MockOptions = {},
): Promise<MockApi> {
  const calls: MockApi = { chatBodies: [], searchQueries: [], cvFiles: [], captchaTokens: [], logins: [] }
  let session: SignedInUser | null = user
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/api/, '')
    const method = request.method()

    if (method === 'POST' && (path === '/cv' || path === '/cv/file')) {
      calls.captchaTokens.push(request.headers()['x-turnstile-token'] ?? null)
    }
    if (method === 'POST' && path === '/cv') return json(route, cvUpload, 201)
    if (method === 'POST' && path === '/cv/file') {
      calls.cvFiles.push(request.postData() ?? '')
      return json(route, cvFileUpload, 201)
    }
    if (method === 'GET' && path === '/cv') return session ? json(route, ownCvs) : json(route, { detail: 'sign in' }, 401)
    if (method === 'DELETE' && /^\/cv\/[^/]+$/.test(path)) return route.fulfill({ status: 204 })
    if (method === 'GET' && path === '/auth/providers') return json(route, providers)
    if (method === 'GET' && path === '/auth/captcha') return json(route, { turnstile_site_key: captchaSiteKey })
    if (method === 'GET' && path === '/auth/me') return json(route, session ?? { authenticated: false })
    const provider = /^\/auth\/login\/([^/]+)$/.exec(path)?.[1]
    if (method === 'GET' && provider) {
      const next = url.searchParams.get('next')
      calls.logins.push({ provider, next })
      session = signedIn
      return route.fulfill({ status: 302, headers: { Location: next ?? '/' } })
    }
    if ((method === 'POST' && path === '/auth/logout') || (method === 'DELETE' && path === '/auth/me')) {
      session = null
      return route.fulfill({ status: 204 })
    }
    if (method === 'GET' && path === '/jobs/search') {
      calls.searchQueries.push(url.searchParams)
      return json(route, searchHits)
    }
    const jobId = /^\/jobs\/(\d+)$/.exec(path)?.[1]
    if (method === 'GET' && jobId) {
      const job = jobDetail(Number(jobId))
      return job ? json(route, job) : json(route, { detail: 'job not found' }, 404)
    }
    if (method === 'POST' && path === '/chat') {
      calls.chatBodies.push(request.postDataJSON())
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
        body: (chat ?? []).join(''),
      })
    }
    return json(route, { detail: `no mock for ${method} ${path}` }, 501)
  })
  return calls
}
