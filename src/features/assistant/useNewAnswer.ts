import { useEffect, useRef, useState, type RefObject } from 'react'
import { config } from '@/config'
import { REDUCED_MOTION } from '@/hooks/useMediaQuery'
import type { Exchange } from './conversation'

/** Smooth, unless the user asked for less motion. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches ? 'auto' : 'smooth'
}

/**
 * Whether the user sees where `element` starts, or above it: it begins above the composer (which
 * covers the window's last `answerScrollThresholdPx`), or the page is scrolled to its bottom.
 */
function inSight(element: Element | null | undefined): boolean {
  const threshold = config.answerScrollThresholdPx
  const fromBottom = document.documentElement.scrollHeight - window.scrollY - window.innerHeight
  if (fromBottom <= threshold) return true
  return element ? element.getBoundingClientRect().top < window.innerHeight - threshold : false
}

const lastIn = (thread: RefObject<HTMLElement | null>) => thread.current?.lastElementChild

/**
 * An answer (or failure) that comes while the user reads farther up never moves the page: `show`
 * offers a button instead, and `jump` scrolls to the exchange and moves focus there. The button
 * goes once the exchange is in sight again.
 */
export function useNewAnswer(thread: RefObject<HTMLElement | null>, latest: Exchange | undefined) {
  // The exchange whose answer was still on its way when the user last scrolled it out of sight.
  const [awayFrom, setAwayFrom] = useState<number | null>(null)
  const current = useRef(latest)
  useEffect(() => {
    current.current = latest
  })

  useEffect(() => {
    const onScroll = () => {
      const exchange = current.current
      // Measured only while an answer is on its way or may be waiting behind the button.
      if (awayFrom === null && exchange?.status !== 'pending') return
      if (inSight(lastIn(thread))) setAwayFrom(null)
      else if (exchange?.status === 'pending') setAwayFrom(exchange.id)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [thread, awayFrom])

  const jump = () => {
    setAwayFrom(null)
    const exchange = lastIn(thread)
    if (!(exchange instanceof HTMLElement)) return
    exchange.focus({ preventScroll: true })
    exchange.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
  }

  const show = latest !== undefined && awayFrom === latest.id && (latest.status === 'answered' || latest.status === 'failed')
  return { show, jump }
}
