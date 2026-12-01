import { useId } from 'react'
import form from '@/components/ui/form.module.css'
import { THEMES, type Theme } from '@/features/profile/storage'
import { t } from '@/i18n'
import styles from './ThemeSwitch.module.css'

/** System, light or dark colours: three radio buttons drawn as one segmented control. */
export function ThemeSwitch({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  // The sidebar and, on a phone, the sheet each have one: the groups need names of their own.
  const name = useId()
  return (
    <fieldset className={styles.switch}>
      <legend className={`${form.label} ${styles.legend}`}>{t.theme.label}</legend>
      <div className={styles.options}>
        {THEMES.map((value) => (
          <label key={value} className={`${styles.option} focus-ring`}>
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={value}
              checked={theme === value}
              onChange={() => onChange(value)}
            />
            {t.theme.options[value]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
