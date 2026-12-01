import { AlertTriangle, FileText } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import form from '@/components/ui/form.module.css'
import { SignInPrompt } from '@/features/auth/ProviderButtons'
import { useFocusOnChange } from '@/hooks/useFocusOnChange'
import { t } from '@/i18n'
import { expiryDate } from './profile'
import styles from './ProfilePage.module.css'
import { useCvDelete } from './useCvDelete'

interface CvStatusProps {
  cvId: string | null
  cvName: string | null
  /** When the API deletes the CV, as it said; null when it did not. */
  expiresAt: string | null
  skills: number
  /** What the card says now (reading, what was read), in the same status region as a deletion. */
  message?: ReactNode
}

/** The stored CV, or why there is none, how long the service keeps it, and deleting it. */
export function CvStatus({ cvId, cvName, expiresAt, skills, message = null }: CvStatusProps) {
  const removal = useCvDelete()
  const { state } = removal
  const deleteButton = useRef<HTMLButtonElement>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const statusRegion = useRef<HTMLOutputElement>(null)

  // The pressed button gives way to others: focus follows, so keyboard and screen-reader users
  // keep their place instead of landing on the page.
  useFocusOnChange(state.status, (was, now) => {
    if (now === 'confirming') confirmButton.current?.focus()
    else if (now === 'deleted') statusRegion.current?.focus()
    else if (was === 'confirming' || was === 'deleting') deleteButton.current?.focus()
  })

  return (
    <>
      {cvId ? (
        <div className={styles.stored}>
          <div className={styles.cvFile}>
            <FileText size={22} aria-hidden="true" />
            <div className={styles.cvInfo}>
              <div className={styles.cvName}>{cvName}</div>
              <div className={form.hint}>{t.cv.storedSummary(skills)}</div>
              <div className={form.hint}>{retention(expiresAt)}</div>
            </div>
            {state.status === 'confirming' || state.status === 'deleting' ? (
              <fieldset className={styles.cvConfirm}>
                <legend className="visually-hidden">{t.cv.deleteQuestion}</legend>
                <Button
                  ref={confirmButton}
                  variant="danger"
                  onClick={() => void removal.remove()}
                  disabled={state.status === 'deleting'}
                >
                  {state.status === 'deleting' ? t.cv.deleting : t.cv.deleteForGood}
                </Button>
                <Button variant="ghost" onClick={removal.cancel} disabled={state.status === 'deleting'}>
                  {t.cv.keep}
                </Button>
              </fieldset>
            ) : (
              <Button ref={deleteButton} variant="outline" onClick={removal.confirm}>
                {t.cv.deleteCv}
              </Button>
            )}
          </div>
          <SignInPrompt text={t.auth.promptCv} />
        </div>
      ) : cvName ? (
        <div className={styles.cvGone}>
          <p className={styles.cvGoneTitle}>
            <AlertTriangle size={16} aria-hidden="true" /> {t.cv.goneTitle}
          </p>
          <p>{t.cv.gone(cvName)}</p>
          <SignInPrompt text={t.auth.promptCvGone} />
        </div>
      ) : (
        <p className={form.hint}>{t.cv.intro}</p>
      )}
      {/* The card's one status region, always there, so screen readers hear each change. */}
      <output ref={statusRegion} tabIndex={-1}>
        {state.status === 'deleted' ? <span className={form.hint}>{t.cv.deleted}</span> : message}
      </output>
      {state.status === 'error' && (
        <p className={form.error} role="alert">
          {state.message}
        </p>
      )}
    </>
  )
}

function retention(expiresAt: string | null): string {
  const expires = expiryDate(expiresAt)
  return expires ? t.cv.keptUntil(expires.toLocaleDateString(t.locale)) : t.cv.keptLimited
}
