import type { ReactNode } from 'react'
import { isRouteErrorResponse } from 'react-router'
import { errorReference } from '@/api/errors'
import page from '@/components/page.module.css'
import { Button } from '@/components/ui/Button'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { t } from '@/i18n'

interface ErrorScreenProps {
  error: unknown
  copy: { title: string; eyebrow: string; heading: string; body: string; reload: string }
  /** More ways out, next to the reload. */
  children?: ReactNode
}

/** What a page (`RouteError`) or the whole app (`AppErrorBoundary`) shows after an error: a reload, and the id to quote. */
export function ErrorScreen({ error, copy, children }: ErrorScreenProps) {
  useDocumentTitle(copy.title)
  const reference = errorReference(error)
  // The raw text is English and for developers: only a dev build shows it.
  const detail = !import.meta.env.DEV
    ? null
    : isRouteErrorResponse(error)
      ? `${error.status} ${error.statusText}`
      : error instanceof Error
        ? error.message
        : null

  return (
    <div className={page.page} role="alert">
      <header className={page.header}>
        <div>
          <p className={page.eyebrow}>{copy.eyebrow}</p>
          <h1 className={page.title}>{copy.heading}</h1>
        </div>
      </header>
      <p className={page.subtitle}>
        {copy.body}
        {detail && <span className={page.errorDetail}> ({detail})</span>}
      </p>
      {reference && (
        <p className={page.errorReference}>
          {t.errors.reference} <span className={page.referenceId}>{reference}</span>
        </p>
      )}
      <p className={page.header}>
        <Button onClick={() => window.location.reload()}>{copy.reload}</Button>
        {children}
      </p>
    </div>
  )
}
