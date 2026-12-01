import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import { useAsync } from './useAsync'

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useAsync', () => {
  it('is idle without a key and does not load', () => {
    const load = vi.fn<(signal: AbortSignal) => Promise<number>>(() => Promise.resolve(1))
    const { result } = renderHook(() => useAsync(null, load))
    expect(result.current.state).toBe('idle')
    expect(load).not.toHaveBeenCalled()
  })

  it('goes from loading to ready', async () => {
    const { result } = renderHook(() => useAsync('a', () => Promise.resolve('value')))
    expect(result.current.state).toBe('loading')
    await waitFor(() => expect(result.current).toMatchObject({ state: 'ready', value: 'value' }))
  })

  it('aborts the previous request and never shows its late result', async () => {
    const requests: Record<string, Deferred<string>> = { a: deferred(), b: deferred() }
    const signals: Record<string, AbortSignal> = {}
    const { result, rerender } = renderHook(({ key }) =>
      useAsync(key, (signal) => {
        signals[key] = signal
        return requests[key]?.promise ?? Promise.reject(new Error('unknown key'))
      }),
    { initialProps: { key: 'a' } })

    rerender({ key: 'b' })
    expect(signals.a?.aborted).toBe(true)
    expect(signals.b?.aborted).toBe(false)

    await act(async () => requests.a?.resolve('stale'))
    expect(result.current.state).toBe('loading')
    await act(async () => requests.b?.resolve('fresh'))
    expect(result.current).toMatchObject({ state: 'ready', value: 'fresh' })
  })

  it('aborts on unmount', () => {
    let signal: AbortSignal | undefined
    const { unmount } = renderHook(() =>
      useAsync('a', (s) => {
        signal = s
        return new Promise(() => {})
      }),
    )
    unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('reports an error with a readable message and loads again on retry', async () => {
    const load = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockRejectedValueOnce(new ApiError('network', 'Could not reach the server.'))
      .mockResolvedValueOnce('second time')
    const { result } = renderHook(() => useAsync('a', load))

    await waitFor(() => expect(result.current).toMatchObject({ state: 'error', message: 'Could not reach the server.' }))
    act(() => result.current.retry())
    expect(result.current.state).toBe('loading')
    await waitFor(() => expect(result.current).toMatchObject({ state: 'ready', value: 'second time' }))
    expect(load).toHaveBeenCalledTimes(2)
  })
})
