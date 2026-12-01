import { useEffect, useRef } from 'react'

/**
 * Calls `onChange(previous, current)` after a render in which `value` changed, never on the
 * first: for moving focus when a control the user pressed is replaced by others.
 */
export function useFocusOnChange<T>(value: T, onChange: (previous: T, current: T) => void) {
  const previous = useRef(value)
  const handler = useRef(onChange)
  useEffect(() => {
    handler.current = onChange
  })
  useEffect(() => {
    const was = previous.current
    previous.current = value
    if (was !== value) handler.current(was, value)
  }, [value])
}
