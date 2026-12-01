import { useState, type KeyboardEvent } from 'react'
import { Chip } from './Chip'
import { t } from '@/i18n'
import styles from './TagInput.module.css'

interface TagInputProps {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  tone?: 'neutral' | 'solid' | 'warning'
  /** No more tags than this; the input says so once it is full. */
  maxItems?: number
  /** No tag longer than this. */
  maxLength?: number
}

export function TagInput({
  label,
  values,
  onChange,
  placeholder = t.common.add,
  tone = 'neutral',
  maxItems,
  maxLength,
}: TagInputProps) {
  const [draft, setDraft] = useState('')
  const limitReached = maxItems !== undefined && values.length >= maxItems ? t.common.tagLimit(maxItems) : null
  const full = limitReached !== null

  const add = () => {
    const value = draft.trim().toLowerCase()
    if (value && !full && !values.includes(value)) onChange([...values, value])
    setDraft('')
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add()
    } else if (event.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1))
    }
  }

  return (
    <div className={`${styles.field} focus-ring`}>
      {values.map((value) => (
        <Chip key={value} label={value} tone={tone} onRemove={() => onChange(values.filter((v) => v !== value))} />
      ))}
      <label className={styles.inputLabel}>
        <span className="visually-hidden">{label}</span>
        <input
          className={styles.input}
          value={draft}
          placeholder={limitReached ?? placeholder}
          maxLength={maxLength}
          disabled={full}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
        />
      </label>
    </div>
  )
}
