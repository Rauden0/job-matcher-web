import {
  charCount,
  clip,
  LIMITS,
  type ChatErrorCode,
  type ChatEvent,
  type ChatProfile,
  type ChatTurn,
  type CitedJob,
} from '@/api/schemas'
import type { Profile } from '@/features/profile/profile'
import { t } from '@/i18n'

export interface ToolStep {
  name: string
  /** What the step does, as a person would say it; never the tool's raw input. */
  label: string
  /** How many results it found, for the tools that report it. */
  count: number | null
  state: 'running' | 'done' | 'failed'
}

export interface Exchange {
  id: number
  question: string
  steps: ToolStep[]
  status: 'pending' | 'answered' | 'failed' | 'stopped'
  answer: string | null
  /** Links in the answer that none of the assistant's tool results contained. */
  unverifiedUrls: string[]
  /** The answer's links that are jobs, named by the API. */
  citedJobs: CitedJob[]
  /** Replayed from the API's cache of recent first questions, not answered afresh. */
  cached: boolean
  error: string | null
  /** The failure's Retry-After, so a retry is held back until it ran out. */
  retryAfterSeconds: number | null
  /** The API no longer has the CV the question was sent with. */
  cvGone: boolean
  /** The failed request's id, for a report. */
  reference: string | null
}

export function newExchange(id: number, question: string): Exchange {
  return {
    id,
    question,
    steps: [],
    status: 'pending',
    answer: null,
    unverifiedUrls: [],
    citedJobs: [],
    cached: false,
    error: null,
    retryAfterSeconds: null,
    cvGone: false,
    reference: null,
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : null

/**
 * A tool call as a step the user can follow. Ids of the CV and paging (`cv_id`, `k`) are
 * internal and never shown; a tool this client does not know gets a neutral label.
 */
export function stepLabel(name: string, input: Record<string, unknown>): string {
  const tools = t.assistant.tools
  const jobId = text(input.job_id) ?? text(input.id)
  switch (name) {
    case 'search_jobs': {
      const query = text(input.query) ?? text(input.q)
      return query ? tools.search(query, text(input.city)) : tools.searchAny
    }
    case 'get_job':
      return jobId ? tools.getJob(jobId) : tools.other
    case 'compare_with_cv':
      return jobId ? tools.compare(jobId) : tools.compareAny
    default:
      return tools.other
  }
}

/** The assistant's error events, worded by their `code`; never by the API's English `message`. */
const CHAT_ERRORS: Record<ChatErrorCode, string> = {
  llm_error: t.errors.llmError,
  tool_failure: t.errors.chatToolFailure,
  budget_exhausted: t.errors.budgetExhausted,
  unfinished: t.errors.chatUnfinished,
  refused: t.errors.chatRefused,
  timeout: t.errors.chatTimeout,
}

/** No code: one this client does not know, or an API from before the codes. */
export function chatErrorMessage(code: ChatErrorCode | undefined): string {
  return code ? CHAT_ERRORS[code] : t.errors.chatUnfinished
}

/**
 * An answer is final. The API can still send something before the stream closes (an error when
 * its deadline runs out while it stores the answer in its cache), and the user can still press
 * Stop or lose the connection: none of that undoes the answer.
 */
export function applyEvent(current: Exchange, event: ChatEvent): Exchange {
  if (current.status === 'answered') return current
  const exchange = event.cached && !current.cached ? { ...current, cached: true } : current
  switch (event.type) {
    case 'tool_call':
      return {
        ...exchange,
        steps: [...exchange.steps, { name: event.name, label: stepLabel(event.name, event.input), count: null, state: 'running' }],
      }
    case 'tool_result': {
      const index = exchange.steps.findLastIndex((step) => step.name === event.name && step.state === 'running')
      const step = exchange.steps[index]
      if (!step) return exchange
      const steps = exchange.steps.with(index, { ...step, count: event.count, state: event.is_error ? 'failed' : 'done' })
      return { ...exchange, steps }
    }
    case 'answer':
      // An empty answer would be an empty bubble: it is an answer that did not come.
      if (!event.text.trim()) return fail(exchange, t.errors.chatUnfinished)
      return {
        ...exchange,
        status: 'answered',
        answer: event.text,
        unverifiedUrls: event.unverified_urls,
        citedJobs: event.cited_jobs,
      }
    case 'error':
      return fail(exchange, chatErrorMessage(event.code))
  }
}

interface Failure {
  retryAfterSeconds?: number | null
  cvGone?: boolean
  reference?: string | null
}

export function fail(
  exchange: Exchange,
  message: string,
  { retryAfterSeconds = null, cvGone = false, reference = null }: Failure = {},
): Exchange {
  if (exchange.status === 'answered') return exchange
  return {
    ...exchange,
    status: 'failed',
    error: message,
    retryAfterSeconds,
    cvGone,
    reference,
    steps: settleSteps(exchange.steps),
  }
}

/** Found by the steps that report a count (searches), summed; null when none did. */
export function foundCount(steps: ToolStep[]): number | null {
  const counts = steps.filter((step) => step.name === 'search_jobs' && step.count !== null).map((step) => step.count ?? 0)
  return counts.length ? counts.reduce((sum, count) => sum + count, 0) : null
}

export function stop(exchange: Exchange): Exchange {
  if (exchange.status === 'answered') return exchange
  return { ...exchange, status: 'stopped', steps: settleSteps(exchange.steps) }
}

function settleSteps(steps: ToolStep[]): ToolStep[] {
  return steps.map((step) => (step.state === 'running' ? { ...step, state: 'failed' } : step))
}

const chars = (turns: ChatTurn[]) => turns.reduce((total, turn) => total + charCount(turn.content), 0)

/**
 * The history sent with the next question: the latest turns, within the API's limits on turns
 * and characters. Older question-and-answer pairs go first; a pair too long to send at all is
 * left out.
 */
export function appendHistory(history: ChatTurn[], question: string, answer: string): ChatTurn[] {
  const pair: ChatTurn[] = [
    { role: 'user', content: question },
    { role: 'assistant', content: answer },
  ]
  if (pair.some((turn) => charCount(turn.content) > LIMITS.historyTurnMaxChars)) return history
  let next = [...history, ...pair].slice(-LIMITS.historyMaxTurns)
  while (chars(next) > LIMITS.historyMaxChars) next = next.slice(2)
  return next
}

/** What a screen reader hears about the latest exchange; errors announce themselves as alerts. */
export function announcement(exchange: Exchange | undefined): string {
  if (!exchange) return ''
  switch (exchange.status) {
    case 'pending':
      return t.assistant.announcePending
    case 'answered':
      // The answer itself is read from the thread: a live region announces status, and an
      // answer can run to thousands of characters.
      return t.assistant.announceAnswered
    case 'stopped':
      return t.assistant.announceStopped
    case 'failed':
      return ''
  }
}

// The API strips with Python's str.strip(), which also takes control characters such as U+001F
// for whitespace: an item it strips to nothing would make every question a 422.
const EDGE_SPACE = /^[\s\p{Cc}]+|[\s\p{Cc}]+$/gu

const trimmed = (item: string) => item.replace(EDGE_SPACE, '')

/** Trimmed and clipped to the API's length, without blanks and repeats, at most `max` of them. */
function profileItems(items: string[], max: number): string[] {
  const kept = items.map((item) => trimmed(clip(trimmed(item), LIMITS.profileItemMaxChars)))
  return [...new Set(kept.filter((item) => item !== ''))].slice(0, max)
}

/** What a question carries of the profile the user edited, within the API's limits. */
export function chatProfile({ skills, mustHave, dealBreakers }: Pick<Profile, 'skills' | 'mustHave' | 'dealBreakers'>): ChatProfile {
  return {
    skills: profileItems(skills, LIMITS.profileSkillsMaxItems),
    must_have: profileItems(mustHave, LIMITS.profileMustHaveMaxItems),
    deal_breakers: profileItems(dealBreakers, LIMITS.profileDealBreakersMaxItems),
  }
}
