import { useEffect, useMemo, useRef } from 'react'

export interface SingleFlight {
  /** A controller for a new request, or null while the previous one still runs. */
  start: () => AbortController | null
  /** Ends `controller`'s turn; false when it was already superseded (see `abort`). */
  finish: (controller: AbortController) => boolean
  isRunning: () => boolean
  /** Aborts the running request; it stays the running one until it finishes. */
  cancel: () => void
  /** Aborts the running request and lets the next one start right away. */
  abort: () => void
}

/** One request at a time, aborted when the component unmounts. */
export function useSingleFlight(): SingleFlight {
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  return useMemo(
    () => ({
      start() {
        if (current.current) return null
        current.current = new AbortController()
        return current.current
      },
      finish(controller) {
        if (current.current !== controller) return false
        current.current = null
        return true
      },
      isRunning: () => current.current !== null,
      cancel: () => current.current?.abort(),
      abort() {
        current.current?.abort()
        current.current = null
      },
    }),
    [],
  )
}
