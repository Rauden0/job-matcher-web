const positiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Number(raw)
  return raw !== undefined && raw.trim() !== '' && Number.isInteger(value) && value > 0 ? value : fallback
}

const env = import.meta.env

/**
 * Operational knobs of the client. The defaults are what the app ships with; a build overrides
 * one with its `VITE_*` variable (a positive integer, anything else is ignored). Values the API
 * contract fixes live in `api/schemas.ts` (`LIMITS`), not here.
 */
export const config = {
  /** Coming back to the page more often than this (ms) reads the session only once. */
  sessionRecheckMs: positiveInt(env.VITE_SESSION_RECHECK_MS, 10_000),
  /** How long the copy button says "copied" (ms). */
  copiedFeedbackMs: positiveInt(env.VITE_COPIED_FEEDBACK_MS, 2000),
  /**
   * How near the bottom of the window (px) still counts as reading the assistant's latest answer:
   * the composer and, on a phone, the tab bar cover about this much. An answer that comes while
   * the user reads farther up offers a button to jump to it instead.
   */
  answerScrollThresholdPx: positiveInt(env.VITE_ANSWER_SCROLL_THRESHOLD_PX, 160),
} as const
