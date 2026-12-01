import type { z } from 'zod/mini'
import { ApiError, httpErrorMessage, isAbortError, parseRetryAfter, requestIdFrom } from './errors'
import { errorBodySchema } from './schemas'
import { t } from '@/i18n'

const BASE = '/api'

const sessionEndedListeners = new Set<() => void>()

/**
 * Runs `listener` each time the API answers 401 `session_ended`: the sign-in this browser held
 * ended elsewhere (a sign-out, the account deleted, the cookie expired), and the API cleared its
 * cookie. Returns the unsubscribe.
 */
export function onSessionEnded(listener: () => void): () => void {
  sessionEndedListeners.add(listener)
  return () => {
    sessionEndedListeners.delete(listener)
  }
}

/** The absolute URL of an API path; absolute so it also resolves outside a browser page. */
export function apiUrl(path: string): string {
  return new URL(`${BASE}${path}`, document.baseURI).toString()
}

/**
 * `fetch`, with network failures turned into ApiError and non-2xx statuses rejected.
 *
 * The API's session cookie owns the user's CV, so it must go with every call. The API is on
 * this origin (nginx or the dev server proxies /api), so `same-origin` sends it; `include`
 * would need CORS with credentials, which the API deliberately does not offer.
 */
export async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await fetch(apiUrl(path), { ...init, credentials: 'same-origin' })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new ApiError('network', t.errors.network, { cause: error })
  }
  if (!response.ok) {
    const error = await httpError(response)
    if (error.code === 'session_ended') sessionEndedListeners.forEach((listener) => listener())
    throw error
  }
  return response
}

export async function requestJson<S extends z.ZodMiniType>(
  path: string,
  schema: S,
  init: RequestInit = {},
): Promise<z.infer<S>> {
  const response = await send(path, { ...init, headers: { Accept: 'application/json', ...init.headers } })
  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    if (isAbortError(error)) throw error
    throw invalidResponse(path, error)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw invalidResponse(path, parsed.error, response)
  return parsed.data
}

/** The request id nginx and the API answer with; nginx sets it on its own error pages too. */
export function responseRequestId(response: Response): string | undefined {
  return requestIdFrom(response.headers.get('X-Request-ID'))
}

export function invalidResponse(path: string, cause: unknown, response?: Response): ApiError {
  return new ApiError('invalid_response', t.errors.invalidResponse, {
    cause,
    detail: path.split('?')[0],
    requestId: response && responseRequestId(response),
  })
}

async function httpError(response: Response): Promise<ApiError> {
  const { code, detail, requestId } = await readError(response)
  const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'))
  const failure = { status: response.status, code, retryAfterSeconds }
  return new ApiError('http', httpErrorMessage(failure), {
    status: response.status,
    code: code ?? undefined,
    detail: detail ?? undefined,
    retryAfterSeconds: retryAfterSeconds ?? undefined,
    requestId: responseRequestId(response) ?? requestId,
  })
}

interface ErrorBody {
  code: string | null
  detail: string | null
  requestId: string | undefined
}

async function readError(response: Response): Promise<ErrorBody> {
  const none = { code: null, detail: null, requestId: undefined }
  try {
    const parsed = errorBodySchema.safeParse(await response.json())
    if (!parsed.success) return none
    const { detail, code, request_id } = parsed.data
    return {
      code: code ?? null,
      detail: typeof detail === 'string' ? detail : detail.map((issue) => issue.msg).join('; '),
      requestId: requestIdFrom(request_id),
    }
  } catch {
    return none
  }
}
