import { Check } from 'lucide-react'
import { useId } from 'react'
import form from './form.module.css'
import styles from './PillGroup.module.css'

interface PillGroupProps<T extends string> {
  label: string
  options: { value: T; label: string }[]
  selected: T[]
  onChange: (selected: T[]) => void
  hint?: string
}

export function PillGroup<T extends string>({ label, options, selected, onChange, hint }: PillGroupProps<T>) {
  const hintId = useId()
  const toggle = (value: T) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])

  return (
    <fieldset className={`${form.field} ${styles.fieldset}`} aria-describedby={hint ? hintId : undefined}>
      <legend className={`${form.label} ${styles.legend}`}>{label}</legend>
      <div className={styles.group}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected.includes(option.value)}
            className={styles.pill}
            onClick={() => toggle(option.value)}
          >
            <Check size={14} strokeWidth={2.5} aria-hidden="true" className={styles.check} />
            {option.label}
          </button>
        ))}
      </div>
      {hint && (
        <span id={hintId} className={form.hint}>
          {hint}
        </span>
      )}
    </fieldset>
  )
}
