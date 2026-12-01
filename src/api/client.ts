import { ApiError, isAbortError } from './errors'
import { apiUrl, invalidResponse, requestJson, responseRequestId, send } from './http'
import {
  authProvidersSchema,
  captchaSchema,
  chatEventSchemas,
  cvFileUploadSchema,
  cvUploadSchema,
  jobDetailSchema,
  searchHitsSchema,
  ownCvsSchema,
  sessionSchema,
  type AuthProvider,
  type ChatEvent,
  type ChatEventType,
  type ChatRequest,
  type CvFileUpload,
  type CvUpload,
  type JobDetail,
  type OwnCv,
  type SearchHit,
  type SearchParams,
  type Session,
} from './schemas'
import { createSseParser, type SseMessage } from './sse'
import { t } from '@/i18n'

export { onSessionEnded } from './http'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

/**
 * The Turnstile site key CV uploads need a token from, as the API publishes it; empty when they
 * need none. Never rejects except on abort: when the API has no key or cannot say, the build's
 * `VITE_TURNSTILE_SITE_KEY` is used, which only a development build sets.
 */
export async function getCaptchaSiteKey(signal?: AbortSignal): Promise<string> {
  const fallback = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? ''
  try {
    const { turnstile_site_key } = await requestJson('/auth/captcha', captchaSchema, { signal })
    return turnstile_site_key.trim() || fallback
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error
    return fallback
  }
}

/** `captchaToken`: a Turnstile token, required when the API is configured with a captcha. */
export function uploadCv(text: string, signal?: AbortSignal, captchaToken?: string): Promise<CvUpload> {
  return requestJson('/cv', cvUploadSchema, {
    method: 'POST',
    headers: captchaToken ? { ...JSON_HEADERS, 'X-Turnstile-Token': captchaToken } : JSON_HEADERS,
    body: JSON.stringify({ text }),
    signal,
  })
}

/**
 * Sends the CV file itself; the API reads PDF, DOCX and plain text or Markdown, deciding by the
 * file's bytes. The browser sets the multipart boundary, so no Content-Type is given here.
 */
export function uploadCvFile(file: File, signal?: AbortSignal, captchaToken?: string): Promise<CvFileUpload> {
  const body = new FormData()
  body.append('file', file, file.name)
  return requestJson('/cv/file', cvFileUploadSchema, {
    method: 'POST',
    headers: captchaToken ? { 'X-Turnstile-Token': captchaToken } : {},
    body,
    signal,
  })
}

/** The signed-in user's CVs, newest first. */
export function listOwnCvs(signal?: AbortSignal): Promise<OwnCv[]> {
  return requestJson('/cv', ownCvsSchema, { signal })
}

/** The sign-in providers the API is configured with; empty when sign-in is off. */
export function getAuthProviders(signal?: AbortSignal): Promise<AuthProvider[]> {
  return requestJson('/auth/providers', authProvidersSchema, { signal })
}

export function getSession(signal?: AbortSignal): Promise<Session> {
  return requestJson('/auth/me', sessionSchema, { signal })
}

/**
 * Where a sign-in starts: a plain navigation, the API redirects to the provider and back to
 * `next` (a path on this site) once it set the session cookie.
 */
export function loginUrl(providerId: string, next: string): string {
  // `//host` and `/\host` are other sites to a browser.
  const safeNext = /^\/(?![/\\])/.test(next) ? next : '/'
  return apiUrl(`/auth/login/${encodeURIComponent(providerId)}?${new URLSearchParams({ next: safeNext })}`)
}

/** An empty body with the JSON type: the API's CSRF check accepts it. */
export async function logout(signal?: AbortSignal): Promise<void> {
  await send('/auth/logout', { method: 'POST', headers: JSON_HEADERS, signal })
}

/** Deletes the account with its CVs, and ends the session. */
export async function deleteAccount(signal?: AbortSignal): Promise<void> {
  await send('/auth/me', { method: 'DELETE', signal })
}

/** Deletes the caller's CV. One that is already gone (expired, or never this session's) counts as deleted. */
export async function deleteCv(cvId: string, signal?: AbortSignal): Promise<void> {
  try {
    await send(`/cv/${encodeURIComponent(cvId)}`, { method: 'DELETE', signal })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return
    throw error
  }
}

export function searchJobs(params: SearchParams, signal?: AbortSignal): Promise<SearchHit[]> {
  const query = new URLSearchParams({ q: params.q, k: String(params.k ?? 20) })
  params.remote_policy?.forEach((value) => query.append('remote_policy', value))
  params.seniority?.forEach((value) => query.append('seniority', value))
  params.tech?.forEach((value) => query.append('tech', value))
  params.exclude?.forEach((value) => query.append('exclude', value))
  if (params.city) query.set('city', params.city)
  if (params.cv_id) query.set('cv_id', params.cv_id)
  if (params.max_years_required !== undefined) {
    query.set('max_years_required', String(params.max_years_required))
  }
  return requestJson(`/jobs/search?${query}`, searchHitsSchema, { signal })
}

export function getJob(id: number, signal?: AbortSignal): Promise<JobDetail> {
  return requestJson(`/jobs/${id}`, jobDetailSchema, { signal })
}

/**
 * The assistant's server-sent events, in order. Ends after the stream closes; throws an
 * `incomplete` ApiError when it closed before an `answer` or `error` event.
 */
export async function* streamChat(body: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
  const response = await send('/chat', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.body) throw invalidResponse('/chat', new Error('response has no body'), response)

  const pending: ChatEvent[] = []
  const parser = createSseParser((message) => {
    const event = toChatEvent(message)
    if (event) pending.push(event)
  })
  let finished = false
  let done = false
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    while (!done) {
      let chunk: ReadableStreamReadResult<string>
      try {
        chunk = await reader.read()
      } catch (error) {
        // The connection broke after the headers: a restart, a proxy timeout, the network.
        if (isAbortError(error) || signal?.aborted) throw error
        done = true
        throw new ApiError('network', t.errors.streamCut, { cause: error, requestId: responseRequestId(response) })
      }
      done = chunk.done
      try {
        if (chunk.done) parser.end()
        else parser.push(chunk.value)
      } catch (error) {
        throw invalidResponse('/chat', error, response)
      }
      for (const event of pending.splice(0)) {
        if (event.type === 'answer' || event.type === 'error') finished = true
        yield event
      }
    }
  } finally {
    // Stopped early (the caller broke off, or a bad line): close the body, so the server ends
    // the stream and frees the slot it holds for this client.
    if (!done) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (!finished) {
    throw new ApiError('incomplete', t.errors.incomplete, { requestId: responseRequestId(response) })
  }
}

function isChatEventType(name: string): name is ChatEventType {
  return Object.hasOwn(chatEventSchemas, name)
}

/** Unknown event names and malformed data are skipped, so one bad frame cannot end the stream. */
function toChatEvent({ event, data }: SseMessage): ChatEvent | null {
  if (!isChatEventType(event)) return null
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  const parsed = chatEventSchemas[event].safeParse(json)
  return parsed.success ? ({ type: event, ...parsed.data } as ChatEvent) : null
}
