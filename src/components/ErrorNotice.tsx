import { AlertCircle, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatWait } from '@/api/errors'
import { useCountdown } from '@/hooks/useCountdown'
import { t } from '@/i18n'
import { Button } from './ui/Button'
import page from './page.module.css'

interface ErrorNoticeProps {
  title: string
  message: string
  onRetry?: () => void
  /** The API's Retry-After: retrying is held back until it ran out. */
  retryAfterSeconds?: number | null
  /** Inside a panel that already has a frame: no frame of its own. */
  inset?: boolean
  /** The request id of the failure (`errorReference`), for the user to quote in a report. */
  reference?: string | null
  /** More actions next to retry. */
  children?: ReactNode
}

export function ErrorNotice({
  title,
  message,
  onRetry,
  retryAfterSeconds = null,
  inset = false,
  reference = null,
  children,
}: ErrorNoticeProps) {
  const left = useCountdown(retryAfterSeconds)
  return (
    <div className={`${page.errorNotice} ${inset ? page.inset : ''}`}>
      <AlertCircle size={20} aria-hidden="true" className={page.errorIcon} />
      <div className={page.errorBody}>
        {/* Only the text is the alert: the retry countdown changes every second, and inside
            the alert a screen reader would read the whole error again each time. */}
        <div role="alert" className={page.errorText}>
          <p className={page.errorTitle}>{title}</p>
          <p>{message}</p>
        </div>
        {/* Outside the alert too: a screen reader need not spell out an id with every error. */}
        {reference && (
          <p className={page.errorReference}>
            {t.errors.reference} <span className={page.referenceId}>{reference}</span>
          </p>
        )}
        {(onRetry || children) && (
          <div className={page.errorActions}>
            {onRetry && (
              <Button variant="outline" onClick={onRetry} disabled={left > 0}>
                <RotateCw size={14} aria-hidden="true" /> {left > 0 ? t.common.retryIn(formatWait(left)) : t.common.retry}
              </Button>
            )}
            {children}
          </div>
        )}
      </div>
    </div>
  )
}
