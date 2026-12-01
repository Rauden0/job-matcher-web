import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { describeError, isAbortError } from '@/api/errors'

export type Load<T> =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'error'; error: unknown; message: string }
  | { state: 'ready'; value: T }

export type AsyncResult<T> = Load<T> & { retry: () => void }

/**
 * Runs `load` whenever `key` changes (`null` means nothing to load). The previous request is
 * aborted, and a result is only shown for the key and attempt it was loaded for, so a stale
 * response can never replace a newer one.
 */
export function useAsync<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): AsyncResult<T> {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<{ token: string; result: Load<T> } | null>(null)
  const run = useEffectEvent(load)
  const token = `${attempt}:${key}`

  useEffect(() => {
    if (key === null) return undefined
    const controller = new AbortController()
    run(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setSettled({ token, result: { state: 'ready', value } })
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setSettled({ token, result: { state: 'error', error, message: describeError(error) } })
      },
    )
    return () => controller.abort()
  }, [key, token])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  if (key === null) return { state: 'idle', retry }
  return settled?.token === token ? { ...settled.result, retry } : { state: 'loading', retry }
}
