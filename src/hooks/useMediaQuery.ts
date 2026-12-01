import { useCallback, useSyncExternalStore } from 'react'

/** Whether a media query matches now, kept up to date; false where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  // Stable per query: a new function each render would resubscribe on every render.
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  )
}

/** Below this width the matches show the list or one job, not both side by side. */
export const SINGLE_COLUMN = '(max-width: 1099px)'

/** The phone layout: a top bar and a tab bar instead of the sidebar (the 720 px of the stylesheets). */
export const NARROW = '(max-width: 720px)'

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
