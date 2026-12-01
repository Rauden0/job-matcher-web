import { useCallback, useState } from 'react'
import { deleteCv } from '@/api/client'
import { describeError, isAbortError } from '@/api/errors'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { CV_DELETED } from './profile'
import { useProfile } from './useProfile'

export type CvDeleteState =
  | { status: 'idle' }
  | { status: 'confirming' }
  | { status: 'deleting' }
  | { status: 'deleted' }
  | { status: 'error'; message: string }

/**
 * Deletes the stored CV from the API, after the user confirmed it. A state belongs to the CV it
 * was about: once another CV is uploaded, "deleted" or an error of the old one is gone.
 */
export function useCvDelete() {
  const { profile, update } = useProfile()
  const { cvId } = profile
  const [entry, setEntry] = useState<{ cvId: string | null; state: CvDeleteState }>({
    cvId,
    state: { status: 'idle' },
  })
  const state: CvDeleteState = entry.cvId === cvId ? entry.state : { status: 'idle' }
  const flight = useSingleFlight()

  const confirm = useCallback(() => setEntry({ cvId, state: { status: 'confirming' } }), [cvId])
  const cancel = useCallback(() => setEntry({ cvId, state: { status: 'idle' } }), [cvId])

  const remove = useCallback(async () => {
    const controller = cvId ? flight.start() : null
    if (!cvId || !controller) return
    setEntry({ cvId, state: { status: 'deleting' } })
    try {
      await deleteCv(cvId, controller.signal)
      // A CV read while this one was being deleted is the profile's now; it stays.
      update((current) => (current.cvId === cvId ? CV_DELETED : {}))
      setEntry({ cvId: null, state: { status: 'deleted' } })
    } catch (error) {
      if (!isAbortError(error)) setEntry({ cvId, state: { status: 'error', message: describeError(error) } })
    } finally {
      flight.finish(controller)
    }
  }, [cvId, update, flight])

  return { state, confirm, cancel, remove }
}
