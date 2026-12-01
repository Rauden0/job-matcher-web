import { useEffect, useEffectEvent, useRef } from 'react'
import { listOwnCvs } from '@/api/client'
import { fromOwnCvs } from './ownCvs'
import { CV_DELETED } from './profile'
import { useProfile } from './useProfile'

/**
 * While signed in, the account's CVs on the API say which CV the profile uses; the CV id in
 * this browser's storage is only the anonymous fallback. They are read again each time the
 * session is (`refreshes`), so a CV uploaded or deleted on another device shows up here. A
 * failed load changes nothing. When the session ends, by a sign-out here, in another tab or on
 * another device, its CVs are out of this browser's reach.
 */
export function useOwnCvs(signedIn: boolean, refreshes: number) {
  const { profile, update } = useProfile()
  const currentCvId = useEffectEvent(() => profile.cvId)
  const wasSignedIn = useRef(false)

  useEffect(() => {
    if (signedIn) wasSignedIn.current = true
    else if (wasSignedIn.current) {
      wasSignedIn.current = false
      update(CV_DELETED)
    }
  }, [signedIn, update])

  // Which read this is: none while anonymous, a new one on each refresh.
  const read = signedIn ? refreshes : null
  useEffect(() => {
    if (read === null) return undefined
    const controller = new AbortController()
    const askedFor = currentCvId()
    listOwnCvs(controller.signal).then(
      // A CV read or deleted meanwhile is newer than this list.
      (cvs) => update((current) => (current.cvId === askedFor ? fromOwnCvs(current, cvs) : {})),
      () => {},
    )
    return () => controller.abort()
  }, [read, update])
}
