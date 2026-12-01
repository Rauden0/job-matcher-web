import { Component, type ReactNode } from 'react'
import { t } from '@/i18n'
import styles from './AppErrorBoundary.module.css'
import { ErrorScreen } from './ErrorScreen'

type State = { failed: false } | { failed: true; error: unknown }

/**
 * Above every provider: catches what the router's error boundaries cannot, such as a provider
 * that throws, or a route's error page that breaks too. Without the shell, which may be what broke.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className={styles.screen}>
        <ErrorScreen error={this.state.error} copy={{ ...t.app.routeError, ...t.app.appError }} />
      </main>
    )
  }
}
