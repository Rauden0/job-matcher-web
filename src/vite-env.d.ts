interface ImportMetaEnv {
  /** Cloudflare Turnstile site key for development, used when the API publishes none or cannot be reached. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** Overrides `config.sessionRecheckMs` (positive integer, ms). */
  readonly VITE_SESSION_RECHECK_MS?: string
  /** Overrides `config.copiedFeedbackMs` (positive integer, ms). */
  readonly VITE_COPIED_FEEDBACK_MS?: string
  /** Overrides `config.answerScrollThresholdPx` (positive integer, px). */
  readonly VITE_ANSWER_SCROLL_THRESHOLD_PX?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
