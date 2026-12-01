import { useEffect, useRef, useState } from 'react'
import form from '@/components/ui/form.module.css'
import { t } from '@/i18n'

/** Loaded on demand and never pinned: Cloudflare requires the live script (no SRI). */
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface RenderOptions {
  sitekey: string
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

export interface TurnstileApi {
  render: (element: HTMLElement, options: RenderOptions) => string | null | undefined
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')))
    script.onerror = () => reject(new Error('turnstile script failed to load'))
    document.head.append(script)
  }).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

interface TurnstileProps {
  siteKey: string
  /** A fresh token, or null when it expired or the check failed. Tokens are single-use. */
  onToken: (token: string | null) => void
}

/** Cloudflare's human check for CV uploads; remount it (`key`) to get a new token. */
export function Turnstile({ siteKey, onToken }: TurnstileProps) {
  const container = useRef<HTMLDivElement>(null)
  const report = useRef(onToken)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    report.current = onToken
  }, [onToken])

  useEffect(() => {
    let widgetId: string | null = null
    let api: TurnstileApi | null = null
    let active = true
    loadTurnstile()
      .then((loaded) => {
        const element = container.current
        if (!active || !element) return
        api = loaded
        // render() throws on a site key Cloudflare does not accept: the same dead end for the user.
        widgetId =
          loaded.render(element, {
            sitekey: siteKey,
            callback: (token) => report.current(token),
            'expired-callback': () => report.current(null),
            'error-callback': () => report.current(null),
          }) ?? null
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      if (api && widgetId !== null) api.remove(widgetId)
      report.current(null)
    }
  }, [siteKey])

  return (
    <div className={form.field}>
      <span className={form.label}>{t.cv.captchaLabel}</span>
      <div ref={container} />
      {failed && (
        <p className={form.error} role="alert">
          {t.cv.captchaFailedToLoad}
        </p>
      )}
    </div>
  )
}
