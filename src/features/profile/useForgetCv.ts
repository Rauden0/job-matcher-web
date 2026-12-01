import { useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { listOwnCvs } from '@/api/client'
import { useAuth } from '@/features/auth/useAuth'
import { fromOwnCvs } from './ownCvs'
import { CV_GONE, type Profile } from './profile'
import { useProfile } from './useProfile'

/**
 * What a 404 for a CV turned out to mean. `gone`: the profile has no CV now (forgotten, or the
 * session that owned it ended). `replaced`: the profile names another CV now, read in another
 * tab or taken from the account. `kept`: the account still has it, so the 404 was not about it.
 */
export type CvCheck = 'gone' | 'replaced' | 'kept'

/**
 * Handles the API's 404 for the CV a request was sent with. Anonymous, the CV is gone: it
 * expired, or it is another browser's. Signed in, the tab may be out of date instead (signed out
 * or a new CV uploaded on another device), so the session and the account's CVs are read again
 * first, and the CV is forgotten only when the account no longer has it. A CV the profile
 * switched to meanwhile is never touched.
 */
export function useForgetCv(): (goneId: string) => Promise<CvCheck> {
  const { update } = useProfile()
  const { session, checkSession } = useAuth()
  const signedIn = useRef(false)
  useEffect(() => {
    signedIn.current = session.status === 'signed_in'
  }, [session.status])

  return useCallback(
    async (goneId: string): Promise<CvCheck> => {
      // Never inside the caller's render or effect: flushSync below needs to run on its own.
      await Promise.resolve()

      /** Applies the changes to the profile as it is now, another tab's save included. */
      const settle = (changesFor: (current: Profile) => Partial<Profile>): CvCheck => {
        let check: CvCheck = 'gone'
        flushSync(() =>
          update((current) => {
            if (current.cvId !== goneId) {
              check = current.cvId ? 'replaced' : 'gone'
              return {}
            }
            const changes = changesFor(current)
            check = !('cvId' in changes) ? 'kept' : changes.cvId ? 'replaced' : 'gone'
            return changes
          }),
        )
        return check
      }
      const forget = () => settle(() => CV_GONE)

      if (!signedIn.current) return forget()
      // A session that ended takes its CVs along (useOwnCvs); an API that cannot say is no
      // reason to doubt the 404.
      const now = await checkSession()
      if (now?.status !== 'signed_in') return forget()
      try {
        const cvs = await listOwnCvs()
        return settle((current) => fromOwnCvs(current, cvs))
      } catch {
        return forget()
      }
    },
    [checkSession, update],
  )
}
