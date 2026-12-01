import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { cvFileUpload, cvUpload, jobDetail, searchHits } from './fixtures'

/** Matches any origin, so it works for the jsdom URL in unit tests. */
export const api = (path: string) => `*/api${path}`

export const defaultHandlers = [
  // No captcha unless a test configures a site key.
  http.get(api('/auth/captcha'), () => HttpResponse.json({ turnstile_site_key: '' })),
  http.post(api('/cv'), () => HttpResponse.json(cvUpload, { status: 201 })),
  http.post(api('/cv/file'), () => HttpResponse.json(cvFileUpload, { status: 201 })),
  http.get(api('/cv'), () => HttpResponse.json([])),
  // Anonymous, with sign-in switched off, unless a test says otherwise.
  http.get(api('/auth/me'), () => HttpResponse.json({ authenticated: false })),
  http.get(api('/auth/providers'), () => HttpResponse.json([])),
  http.delete(api('/cv/:id'), () => new HttpResponse(null, { status: 204 })),
  http.get(api('/jobs/search'), () => HttpResponse.json(searchHits)),
  http.get(api('/jobs/:id'), ({ params }) => {
    const job = jobDetail(Number(params.id))
    return job ? HttpResponse.json(job) : HttpResponse.json({ detail: 'job not found' }, { status: 404 })
  }),
]

export const server = setupServer(...defaultHandlers)
