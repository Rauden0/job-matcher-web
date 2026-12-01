import { createContext, useContext } from 'react'
import type { AuthProvider, SignedInUser } from '@/api/schemas'

export type SessionState = { status: 'loading' } | { status: 'anonymous' } | { status: 'signed_in'; user: SignedInUser }

export interface AuthState {
  session: SessionState
  /** Empty while loading, when sign-in is off, or when the API could not say. */
  providers: AuthProvider[]
  /**
   * Counts the times the page came back into view and the session was read again: what hangs on
   * the session (the account's CVs) is read again on each.
   */
  refreshes: number
  /** A call was answered `session_ended`: the sign-in ended under the page. Until dismissed or signed in again. */
  sessionEnded: boolean
  dismissSessionEnded: () => void
  /** Reads the session again now; null when the API could not say, and nothing changed then. */
  checkSession: () => Promise<SessionState | null>
  /** Both throw an ApiError when the API refuses; the session stays as it was then. */
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth must be used inside AuthProvider')
  return state
}
