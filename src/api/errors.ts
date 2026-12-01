import { t } from '@/i18n'

export type ApiErrorKind =
  /** The API answered with a non-2xx status. */
  | 'http'
  /** The request never got an answer: offline, DNS, CORS, connection reset. */
  | 'network'
  /** The API answered 2xx with a body that does not match the schema. */
  | 'invalid_response'
  /** A streamed answer ended before its final event. */
  | 'incomplete'

interface ApiErrorOptions {
  status?: number
  /** The API's machine-readable error code (`rate_limited`, `not_found`, `captcha_failed`…). */
  code?: string
  /** The API's own English text: for logs and tests, never shown. */
  detail?: string
  retryAfterSeconds?: number
  /** The id nginx and the API logged the request under (`X-Request-ID`): what a report quotes. */
  requestId?: string
  cause?: unknown
}

/** Every failure of the API client except an abort is an ApiError; `message` is fit to show (Czech). */
export class ApiError extends Error {
  override readonly name = 'ApiError'
  readonly kind: ApiErrorKind
  readonly status: number | null
  readonly code: string | null
  readonly detail: string | null
  readonly retryAfterSeconds: number | null
  readonly requestId: string | null

  constructor(kind: ApiErrorKind, message: string, options: ApiErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.kind = kind
    this.status = options.status ?? null
    this.code = options.code ?? null
    this.detail = options.detail ?? null
    this.retryAfterSeconds = options.retryAfterSeconds ?? null
    this.requestId = options.requestId ?? null
  }
}

/** What the API takes as a request id; anything else is not shown. */
const REQUEST_ID = /^[\w.-]{1,64}$/

/** The first of the values that is a request id. */
export function requestIdFrom(...values: (string | null | undefined)[]): string | undefined {
  return values.find((value): value is string => typeof value === 'string' && REQUEST_ID.test(value))
}

/** The request id to quote when reporting a failure, when the API or nginx gave one. */
export function errorReference(error: unknown): string | null {
  return error instanceof ApiError ? error.requestId : null
}

/** By name, not `instanceof DOMException`: fetch may come from another realm (a polyfill, jsdom). */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

/** A wait as people say it: "30 s", "2 min", "3 h". */
export function formatWait(seconds: number): string {
  if (seconds < 60) return t.wait.seconds(Math.ceil(seconds))
  if (seconds < 3600) return t.wait.minutes(Math.ceil(seconds / 60))
  return t.wait.hours(Math.ceil(seconds / 3600))
}

const later = (retryAfterSeconds: number | null, fallback: string) =>
  retryAfterSeconds ? t.errors.tryAgainIn(formatWait(retryAfterSeconds)) : fallback

/**
 * Fixed texts by the API's error code. The API's `detail` is English and meant for logs and
 * developers; it is never shown.
 */
const BY_CODE: Record<string, string> = {
  unauthenticated: t.errors.unauthenticated,
  session_ended: t.errors.sessionEnded,
  captcha_failed: t.errors.captchaFailed,
  csrf_rejected: t.errors.csrfRejected,
  not_found: t.errors.notFound,
  unsupported_file_type: t.errors.unsupportedFile,
  validation_error: t.errors.validation,
  budget_exhausted: t.errors.budgetExhausted,
  llm_unavailable: t.errors.llmUnavailable,
  llm_error: t.errors.llmError,
  captcha_unavailable: t.errors.captchaUnavailable,
  auth_unavailable: t.errors.authUnavailable,
}

export interface HttpFailure {
  status: number
  code: string | null
  retryAfterSeconds: number | null
}

export function httpErrorMessage({ status, code, retryAfterSeconds }: HttpFailure): string {
  if (status === 429) return `${t.errors.rateLimited} ${later(retryAfterSeconds, t.errors.rateLimitedLater)}`
  if (status === 503 && code === 'server_busy') {
    return `${t.errors.serverBusy} ${later(retryAfterSeconds, t.errors.serverBusyLater)}`
  }
  const known = code !== null && Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : undefined
  if (known) return known
  if (status === 401) return t.errors.unauthenticated
  if (status === 403) return t.errors.forbidden
  if (status === 404) return t.errors.notFound
  if (status === 413) return t.errors.tooLarge
  if (status === 415) return t.errors.unsupportedFile
  if (status === 422) return t.errors.validation
  if (status === 502 || status === 504) return t.errors.badGateway
  if (status >= 500) return t.errors.serverFailed
  return t.errors.httpStatus(status)
}

/** `Retry-After` is either delay-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return seconds > 0 ? seconds : null
  }
  const date = Date.parse(trimmed)
  if (Number.isNaN(date)) return null
  const seconds = Math.ceil((date - now) / 1000)
  return seconds > 0 ? seconds : null
}

export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return t.errors.generic
}
