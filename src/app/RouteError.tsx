import { Link, useRouteError } from 'react-router'
import { buttonClass } from '@/components/ui/buttonClass'
import { t } from '@/i18n'
import { ErrorScreen } from './ErrorScreen'
import { PageLoadError } from './lazyPage'

/** Shown instead of a page that threw while rendering, or whose code did not load. */
export function RouteError() {
  const error = useRouteError()
  const copy = error instanceof PageLoadError ? { ...t.app.routeError, ...t.app.pageLoadError } : t.app.routeError
  return (
    <ErrorScreen error={error} copy={copy}>
      <Link to="/" className={buttonClass('outline')}>
        {copy.home}
      </Link>
    </ErrorScreen>
  )
}
