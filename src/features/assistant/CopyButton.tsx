import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { config } from '@/config'
import { t } from '@/i18n'
import styles from './AssistantPage.module.css'

const copy = t.assistant

/** Copies an answer's text; not shown where the clipboard is not available. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), config.copiedFeedbackMs)
    return () => clearTimeout(timer)
  }, [copied])
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null
  return (
    <Button
      variant="ghost"
      className={styles.small}
      onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copied ? copy.copied : copy.copy}
    </Button>
  )
}
