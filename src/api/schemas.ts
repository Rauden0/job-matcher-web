import { z } from 'zod/mini'

/**
 * Response schemas mirror the pydantic models in ../job-matcher (Rauden0/job-matcher). Unknown keys are
 * stripped, so the API may add fields freely; contract.test.ts checks schemas, fixtures and LIMITS
 * against the API's OpenAPI document in openapi.json.
 */
export const REMOTE_POLICIES = ['onsite', 'hybrid', 'remote_country', 'remote_region', 'remote_global'] as const
export const SENIORITIES = ['junior', 'medior', 'senior', 'staff'] as const

export type RemotePolicy = (typeof REMOTE_POLICIES)[number]
export type Seniority = (typeof SENIORITIES)[number]

export const cvProfileSchema = z.object({
  skills: z.array(z.string()),
  // null when the CV states no experience; CVs the API stored before it said so read 0.
  years_experience: z.catch(z.nullable(z.number()), null),
  languages: z.array(z.string()),
  city: z.nullable(z.string()),
})

/** When the API deletes the CV (ISO 8601), fixed at upload. An API from before it said so sends none. */
const expiresAtSchema = z.catch(z.optional(z.string()), undefined)

export const cvUploadSchema = z.object({
  // uuid.UUID in the API: any 8-4-4-4-12 hex id, not only RFC 4122 versions.
  cv_id: z.guid(),
  profile: cvProfileSchema,
  expires_at: expiresAtSchema,
})

export const CV_FILE_TYPES = ['pdf', 'docx', 'text'] as const

/** What the API read a CV file as; `pages` only for a PDF. */
export const sourceFileSchema = z.object({
  name: z.string(),
  type: z.catch(z.optional(z.enum(CV_FILE_TYPES)), undefined),
  pages: z.catch(z.optional(z.int()), undefined),
})

export const cvFileUploadSchema = z.object({
  cv_id: z.guid(),
  profile: cvProfileSchema,
  expires_at: expiresAtSchema,
  source_file: z.catch(z.optional(sourceFileSchema), undefined),
})

/** One of a signed-in user's CVs (`GET /cv`). The API keeps no file name. */
export const ownCvSchema = z.object({
  cv_id: z.guid(),
  created_at: z.string(),
  expires_at: expiresAtSchema,
  profile: cvProfileSchema,
})

/** `GET /cv` for a signed-in user: their own CVs, newest first. */
export const ownCvsSchema = z.array(ownCvSchema)

export const authProviderSchema = z.object({ id: z.string().check(z.minLength(1)), name: z.string() })
export const authProvidersSchema = z.array(authProviderSchema)

/** `GET /auth/captcha`: the Turnstile site key CV uploads need a token from; empty when they need none. */
export const captchaSchema = z.object({ turnstile_site_key: z.string() })

const nullableText = z.catch(z.nullable(z.string()), null)

export const signedInSchema = z.object({
  authenticated: z.literal(true),
  provider: z.string(),
  name: nullableText,
  email: nullableText,
  avatar_url: nullableText,
})
export const anonymousSchema = z.object({ authenticated: z.literal(false) })
export const sessionSchema = z.union([signedInSchema, anonymousSchema])

/** How a job fits the CV, as the API's agent tools report it: missing required skills, years short. */
export const fitSchema = z.object({
  missing_required: z.catch(z.array(z.string()), []),
  years_gap: z.catch(z.nullable(z.number()), null),
})

export const searchHitSchema = z.object({
  job_id: z.int(),
  title: z.string(),
  company: z.string(),
  location: z.nullable(z.string()),
  url: z.string(),
  seniority: z.nullable(z.string()),
  years_required_min: z.nullable(z.number()),
  remote_policy: z.nullable(z.string()),
  snippet: z.string(),
  score: z.number(),
  // Only when the search was sent with `cv_id`.
  fit: z.catch(z.optional(fitSchema), undefined),
})

export const searchHitsSchema = z.array(searchHitSchema)

export const jobDetailSchema = z.object({
  id: z.int(),
  title: z.string(),
  company: z.string(),
  url: z.string(),
  location_raw: z.nullable(z.string()),
  description: z.string(),
  seniority: z.nullable(z.string()),
  years_required_min: z.nullable(z.number()),
  remote_policy: z.nullable(z.string()),
  office_city: z.nullable(z.string()),
  salary_min: z.nullable(z.number()),
  salary_max: z.nullable(z.number()),
  currency: z.nullable(z.string()),
  contract_type: z.nullable(z.string()),
  tech_stack: z.array(z.string()),
  status: z.string(),
  first_seen_at: z.string(),
  last_seen_at: z.string(),
})

/** Set on every event of a first turn the API replays from its answer cache. */
const cached = z.catch(z.optional(z.boolean()), undefined)

/**
 * The `code` of the assistant's error events (`ERROR_CODES` in job-matcher's `agent/loop.py`).
 * Their `message` is the API's English text and is not read.
 */
export const CHAT_ERROR_CODES = ['llm_error', 'tool_failure', 'budget_exhausted', 'unfinished', 'refused', 'timeout'] as const

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[number]

/**
 * A link of an answer that is a job, named as the API's tools or database have it, never by the
 * answer's own words. A link it does not name is no known job.
 */
export const citedJobSchema = z.object({
  url: z.string(),
  title: z.string(),
  company: z.catch(z.string(), ''),
})

/** The `data` of each server-sent event, keyed by the event name. */
export const chatEventSchemas = {
  tool_call: z.object({ name: z.string(), input: z.record(z.string(), z.unknown()), cached }),
  tool_result: z.object({ name: z.string(), is_error: z.boolean(), count: z.nullable(z.number()), cached }),
  answer: z.object({
    text: z.string(),
    unverified_urls: z.catch(z.array(z.string()), []),
    cited_jobs: z.catch(z.array(citedJobSchema), []),
    cached,
  }),
  // A code this client does not know is still an error, worded as an unfinished answer.
  error: z.object({ code: z.catch(z.optional(z.enum(CHAT_ERROR_CODES)), undefined), cached }),
}

export type ChatEventType = keyof typeof chatEventSchemas

export type ChatEvent = {
  [K in ChatEventType]: { type: K } & z.infer<(typeof chatEventSchemas)[K]>
}[ChatEventType]

/**
 * Error bodies: `{detail, code, request_id}` from the API's handlers; plain FastAPI bodies (a
 * list of issues for a 422) are still read.
 */
export const errorBodySchema = z.object({
  detail: z.union([z.string(), z.array(z.object({ msg: z.string() }))]),
  code: z.catch(z.optional(z.string()), undefined),
  request_id: z.catch(z.optional(z.string()), undefined),
})

export type CvProfile = z.infer<typeof cvProfileSchema>
export type CvUpload = z.infer<typeof cvUploadSchema>
export type CvFileUpload = z.infer<typeof cvFileUploadSchema>
export type SourceFile = z.infer<typeof sourceFileSchema>
export type OwnCv = z.infer<typeof ownCvsSchema>[number]
export type AuthProvider = z.infer<typeof authProvidersSchema>[number]
export type Session = z.infer<typeof sessionSchema>
export type SignedInUser = Extract<Session, { authenticated: true }>
export type CitedJob = z.infer<typeof citedJobSchema>
export type Fit = z.infer<typeof fitSchema>
export type SearchHit = z.infer<typeof searchHitSchema>
export type JobDetail = z.infer<typeof jobDetailSchema>

export interface SearchParams {
  q: string
  remote_policy?: RemotePolicy[]
  city?: string
  max_years_required?: number
  seniority?: Seniority[]
  tech?: string[]
  /** Deal-breakers: the API leaves out every job whose text has one of them as whole words. */
  exclude?: string[]
  k?: number
  /** The caller's CV: every hit then has `fit`. Someone else's or a deleted CV is a 404. */
  cv_id?: string
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

/**
 * What the user set in their profile by hand, sent with every question: the agent reads it as
 * data next to the CV's profile. Within the `LIMITS.profile*` limits.
 */
export interface ChatProfile {
  skills: string[]
  must_have: string[]
  deal_breakers: string[]
}

export interface ChatRequest {
  message: string
  cv_id: string | null
  history: ChatTurn[]
  profile: ChatProfile
}

/** Request limits enforced by the API; going past them is a 422. */
export const LIMITS = {
  cvMinChars: 50,
  cvMaxChars: 50_000,
  /**
   * `POST /cv/file`: the API takes 5 MiB for the whole multipart request, so the file itself
   * keeps 64 KiB of headroom for the form's headers.
   */
  cvFileMaxBytes: 5 * 1024 * 1024 - 64 * 1024,
  queryMinChars: 2,
  queryMaxChars: 500,
  /** `GET /jobs/search`: at most this many `tech` values, each this long; one `city`. */
  techMaxItems: 10,
  techMaxChars: 50,
  /** `GET /jobs/search`: at most this many `exclude` terms (deal-breakers), each this long. */
  excludeMaxItems: 20,
  excludeMaxChars: 50,
  cityMaxChars: 100,
  messageMaxChars: 4000,
  historyMaxTurns: 40,
  /** The API's cap on one history turn and on all of them together (`HISTORY_CHARS`). */
  historyTurnMaxChars: 20_000,
  historyMaxChars: 24_000,
  /** `POST /chat` `profile`: at most this many skills, must-haves and deal-breakers, each 1 to this long. */
  profileSkillsMaxItems: 60,
  profileMustHaveMaxItems: 20,
  profileDealBreakersMaxItems: 20,
  profileItemMaxChars: 60,
} as const

/**
 * A text's length the way the API counts it against LIMITS: in code points, so an emoji is one
 * where `length` says two. An input's `maxLength` counts like `length`, which is only stricter.
 */
export function charCount(text: string): number {
  return Array.from(text).length
}

/** `text` cut to at most `max` characters, counted by `charCount`: an emoji is never halved. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : Array.from(text).slice(0, max).join('')
}
