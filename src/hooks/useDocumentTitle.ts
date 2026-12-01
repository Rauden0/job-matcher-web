import { useEffect } from 'react'
import { t } from '@/i18n'

const APP_NAME = t.appName

/** Sets the tab title, which screen readers also announce after a route change. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`
  }, [title])
}
