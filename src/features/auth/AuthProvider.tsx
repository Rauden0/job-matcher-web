import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { deleteAccount as deleteAccountRequest, getAuthProviders, getSession, logout, onSessionEnded } from '@/api/client'
import type { AuthProvider as Provider, Session } from '@/api/schemas'
import { config } from '@/config'
import { AuthContext, type SessionState } from './useAuth'

/** Tabs of this site hear each other's sign-out on this channel. */
const CHANNEL = 'jobmatcher.session'
const SIGNED_OUT = 'signed_out'

const toState = (me: Session): SessionState =>
  me.authenticated ? { status: 'signed_in', user: me } : { status: 'anonymous' }

const same = (a: SessionState, b: SessionState) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Who is signed in. The session can end under a running page: signing out, on any device, ends
 * every session of the account, so does deleting it, and the cookie expires. So the session is
 * read again whenever the page comes back into view, and a sign-out in one tab reaches the
 * others at once. A call the API answers with 401 `session_ended` ends it here too, and says so
 * (`sessionEnded`). An API without sign-in (or one that is down) leaves the user anonymous with no
 * providers; a later read that fails changes nothing.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [providers, setProviders] = useState<Provider[]>([])
  const [refreshes, setRefreshes] = useState(0)
  const [sessionEnded, setSessionEnded] = useState(false)
  const live = useRef<AbortController | null>(null)
  const pending = useRef<Promise<SessionState | null> | null>(null)
  const lastRead = useRef(0)
  const channel = useRef<BroadcastChannel | null>(null)

  const checkSession = useCallback((): Promise<SessionState | null> => {
    const signal = live.current?.signal
    if (!signal || signal.aborted) return Promise.resolve(null)
    if (pending.current) return pending.current
    lastRead.current = Date.now()
    const read = getSession(signal).then(
      (me) => {
        const next = toState(me)
        if (!signal.aborted) {
          setSession((current) => (same(current, next) ? current : next))
          if (next.status === 'signed_in') setSessionEnded(false)
        }
        return next
      },
      () => null,
    )
    pending.current = read
    void read.finally(() => {
      if (pending.current === read) pending.current = null
    })
    return read
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    live.current = controller
    void checkSession().then((next) => {
      if (next === null && !controller.signal.aborted) {
        setSession((current) => (current.status === 'loading' ? { status: 'anonymous' } : current))
      }
    })
    getAuthProviders(controller.signal).then(setProviders, () => {})
    return () => {
      controller.abort()
      live.current = null
      pending.current = null
    }
  }, [checkSession])

  // Back from another tab or window: the session, and what hangs on it, may have changed.
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRead.current < config.sessionRecheckMs) return
      void checkSession().then((next) => {
        if (next) setRefreshes((count) => count + 1)
      })
    }
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('focus', recheck)
    return () => {
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('focus', recheck)
    }
  }, [checkSession])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const tabs = new BroadcastChannel(CHANNEL)
    tabs.onmessage = (event: MessageEvent) => {
      if (event.data === SIGNED_OUT) setSession({ status: 'anonymous' })
    }
    channel.current = tabs
    return () => {
      channel.current = null
      tabs.close()
    }
  }, [])

  // The API cleared the cookie with its answer, so every tab of this browser is anonymous now.
  useEffect(
    () =>
      onSessionEnded(() => {
        setSession({ status: 'anonymous' })
        setSessionEnded(true)
        channel.current?.postMessage(SIGNED_OUT)
      }),
    [],
  )

  const dismissSessionEnded = useCallback(() => setSessionEnded(false), [])

  const signOut = useCallback(async () => {
    await logout()
    setSession({ status: 'anonymous' })
    channel.current?.postMessage(SIGNED_OUT)
  }, [])

  const deleteAccount = useCallback(async () => {
    await deleteAccountRequest()
    setSession({ status: 'anonymous' })
    channel.current?.postMessage(SIGNED_OUT)
  }, [])

  const value = useMemo(
    () => ({ session, providers, refreshes, sessionEnded, dismissSessionEnded, checkSession, signOut, deleteAccount }),
    [session, providers, refreshes, sessionEnded, dismissSessionEnded, checkSession, signOut, deleteAccount],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
