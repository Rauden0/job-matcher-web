import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import styles from './AssistantPage.module.css'

const copy = t.assistant

/** "Přemýšlím…" with the seconds it has taken so far. */
export function Thinking() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p className={styles.thinking}>
      {copy.thinking}
      <span className={styles.dots} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {seconds > 0 && <span className={styles.elapsed}>{copy.elapsed(seconds)}</span>}
    </p>
  )
}
