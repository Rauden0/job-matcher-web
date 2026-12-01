import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSingleFlight } from './useSingleFlight'

describe('useSingleFlight', () => {
  it('runs one request at a time; cancel keeps it running, abort frees the slot', () => {
    const { result } = renderHook(() => useSingleFlight())
    const first = result.current.start()
    expect(first).not.toBeNull()
    expect(result.current.start()).toBeNull()

    result.current.cancel()
    expect(first?.signal.aborted).toBe(true)
    expect(result.current.isRunning()).toBe(true)

    result.current.abort()
    const second = result.current.start()
    expect(second).not.toBeNull()
    expect(first && result.current.finish(first)).toBe(false)
    expect(second && result.current.finish(second)).toBe(true)
    expect(result.current.isRunning()).toBe(false)
  })

  it('aborts the running request on unmount', () => {
    const { result, unmount } = renderHook(() => useSingleFlight())
    const controller = result.current.start()
    unmount()
    expect(controller?.signal.aborted).toBe(true)
  })
})
