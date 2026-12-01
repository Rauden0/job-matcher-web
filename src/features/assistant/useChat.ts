import { useCallback, useRef, useState } from 'react'
import { streamChat } from '@/api/client'
import { ApiError, describeError, errorReference, isAbortError } from '@/api/errors'
import { clip, LIMITS, type ChatProfile, type ChatTurn } from '@/api/schemas'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import type { CvCheck } from '@/features/profile/useForgetCv'
import { t } from '@/i18n'
import { appendHistory, applyEvent, fail, newExchange, stop, type Exchange } from './conversation'

export interface Chat {
  exchanges: Exchange[]
  busy: boolean
  /**
   * Sends a question and says whether it went: not while an answer is still streaming, nor an
   * empty one. The answer then streams into `exchanges`.
   */
  ask: (question: string) => boolean
  /** Asks a failed or stopped exchange's question again, as the latest one. */
  retry: (exchangeId: number) => void
  cancel: () => void
  /** Starts over: no exchanges, no history; stops an answer still streaming. */
  reset: () => void
}

/**
 * Every question carries `cvId` and `profile` as they are when it is sent (`chatProfile`).
 * `onCvGone` runs with the CV sent with a question when the API answers 404 for it, and says
 * whether the CV is gone (expired, another browser's), the profile has another one now, or the
 * CV is still there. Pass a stable function, and a `profile` that changes only with its values.
 */
export function useChat(
  cvId: string | null,
  profile: ChatProfile,
  onCvGone: (cvId: string) => Promise<CvCheck>,
): Chat {
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [busy, setBusy] = useState(false)
  const history = useRef<ChatTurn[]>([])
  const flight = useSingleFlight()
  const nextId = useRef(0)

  const stream = useCallback(
    async (id: number, message: string, controller: AbortController) => {
      const update = (change: (exchange: Exchange) => Exchange) =>
        setExchanges((all) => all.map((exchange) => (exchange.id === id ? change(exchange) : exchange)))
      let answer = ''
      try {
        const request = { message, cv_id: cvId, history: history.current, profile }
        for await (const event of streamChat(request, controller.signal)) {
          if (event.type === 'answer' && !answer) answer = event.text.trim() ? event.text : ''
          update((exchange) => applyEvent(exchange, event))
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) update(stop)
        else if (cvId && error instanceof ApiError && error.status === 404) {
          const check = await onCvGone(cvId)
          update((exchange) =>
            check === 'gone'
              ? fail(exchange, t.assistant.cvGone, { cvGone: true })
              : check === 'replaced'
                ? fail(exchange, t.assistant.cvChanged)
                : fail(exchange, describeError(error), { reference: errorReference(error) }),
          )
        } else {
          const retryAfterSeconds = error instanceof ApiError ? error.retryAfterSeconds : null
          const reference = errorReference(error)
          update((exchange) => fail(exchange, describeError(error), { retryAfterSeconds, reference }))
        }
      } finally {
        // Still this conversation's (not started over): an answer that came counts, even when
        // the stream then failed or was stopped.
        if (flight.finish(controller)) {
          if (answer) history.current = appendHistory(history.current, message, answer)
          setBusy(false)
        }
      }
    },
    [cvId, profile, onCvGone, flight],
  )

  const ask = useCallback(
    (question: string): boolean => {
      const message = clip(question.trim(), LIMITS.messageMaxChars)
      if (!message) return false
      const controller = flight.start()
      if (!controller) return false
      const id = nextId.current++
      setExchanges((all) => [...all, newExchange(id, message)])
      setBusy(true)
      void stream(id, message, controller)
      return true
    },
    [flight, stream],
  )

  const retry = useCallback(
    (exchangeId: number) => {
      if (flight.isRunning()) return
      const earlier = exchanges.find((exchange) => exchange.id === exchangeId)
      if (!earlier || (earlier.status !== 'failed' && earlier.status !== 'stopped')) return
      setExchanges((all) => all.filter((exchange) => exchange.id !== exchangeId))
      ask(earlier.question)
    },
    [ask, exchanges, flight],
  )

  const cancel = flight.cancel

  const reset = useCallback(() => {
    flight.abort()
    history.current = []
    setExchanges([])
    setBusy(false)
  }, [flight])

  return { exchanges, busy, ask, retry, cancel, reset }
}
