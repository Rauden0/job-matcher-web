import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '@/i18n'
import styles from './Chip.module.css'

type Tone = 'neutral' | 'solid' | 'warning' | 'outline' | 'success'

interface ChipProps {
  label: string
  tone?: Tone
  onRemove?: () => void
  icon?: ReactNode
}

export function Chip({ label, tone = 'neutral', onRemove, icon }: ChipProps) {
  return (
    <span className={`${styles.chip} ${styles[tone]}`}>
      {icon}
      {label}
      {onRemove && (
        <button type="button" className={styles.remove} onClick={onRemove} aria-label={t.common.remove(label)}>
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </span>
  )
}
