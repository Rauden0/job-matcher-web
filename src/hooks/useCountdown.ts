import { useEffect, useState } from 'react'

/** Whole seconds left of `seconds` from when it was given (or changed); 0 when none. */
export function useCountdown(seconds: number | null): number {
  const [state, setState] = useState<{ from: number | null; left: number }>({ from: seconds, left: seconds ?? 0 })
  const current = state.from === seconds ? state : { from: seconds, left: seconds ?? 0 }
  if (current !== state) setState(current)

  useEffect(() => {
    if (!current.left) return undefined
    const timer = setTimeout(() => setState((s) => ({ ...s, left: Math.max(0, s.left - 1) })), 1000)
    return () => clearTimeout(timer)
  }, [current.left])

  return current.left
}
