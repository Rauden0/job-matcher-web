import { useId, useRef, useState } from 'react'
import { describeError } from '@/api/errors'
import type { SignedInUser } from '@/api/schemas'
import { Button } from '@/components/ui/Button'
import form from '@/components/ui/form.module.css'
import { useFocusOnChange } from '@/hooks/useFocusOnChange'
import { t } from '@/i18n'
import styles from './AccountPanel.module.css'
import { Avatar } from './Avatar'
import { ProviderButtons } from './ProviderButtons'
import { useAuth } from './useAuth'

interface AccountPanelProps {
  /**
   * After signing out or deleting the account here; the buttons are gone, focus goes there.
   * `forgetProfile`: the user wants nothing of the profile left in this browser (always so after
   * deleting the account).
   */
  onSignedOut?: (forgetProfile: boolean) => void
}

/** Sign-in buttons, or who is signed in with sign-out and account deletion. */
export function AccountPanel({ onSignedOut }: AccountPanelProps) {
  const { session, providers } = useAuth()
  if (session.status === 'loading') return null
  if (session.status === 'signed_in') return <SignedIn user={session.user} onSignedOut={onSignedOut} />
  if (providers.length === 0) return null

  return (
    <section aria-label={t.app.account} className={styles.account}>
      <p className={styles.pitch}>{t.auth.pitch}</p>
      <ProviderButtons />
    </section>
  )
}

type ActionState =
  | { status: 'idle' }
  | { status: 'confirming' }
  | { status: 'busy'; action: 'sign_out' | 'delete' }
  | { status: 'error'; message: string }

function SignedIn({ user, onSignedOut }: { user: SignedInUser; onSignedOut?: (forgetProfile: boolean) => void }) {
  const { signOut, deleteAccount } = useAuth()
  const [state, setState] = useState<ActionState>({ status: 'idle' })
  // On by default: a shared or library computer should not hand the next person this profile.
  const [forgetProfile, setForgetProfile] = useState(true)
  const forgetId = useId()
  // The panel is in the sidebar and, on a phone, in the sheet too: ids must differ.
  const hintId = useId()
  const busy = state.status === 'busy'
  const deleteButton = useRef<HTMLButtonElement>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const confirming = state.status === 'confirming' || (state.status === 'busy' && state.action === 'delete')

  // The confirmation replaces the pressed button and back: focus follows it.
  useFocusOnChange(confirming, (_was, now) => (now ? confirmButton : deleteButton).current?.focus())

  const run = async (action: 'sign_out' | 'delete') => {
    setState({ status: 'busy', action })
    try {
      await (action === 'delete' ? deleteAccount() : signOut())
      onSignedOut?.(action === 'delete' || forgetProfile)
    } catch (error) {
      setState({ status: 'error', message: describeError(error) })
    }
  }

  return (
    <section aria-label={t.app.account} className={styles.account}>
      <div className={styles.user}>
        <Avatar user={user} />
        <div className={styles.who}>
          <div className={styles.name}>{user.name ?? t.auth.unnamed}</div>
          {user.email && <div className={`${form.hint} ${styles.email}`}>{user.email}</div>}
        </div>
      </div>
      {confirming ? (
        <fieldset className={styles.confirm}>
          <legend className={form.hint}>{t.auth.deleteConfirm}</legend>
          <div className={styles.buttons}>
            <Button ref={confirmButton} variant="danger" className={styles.small} onClick={() => void run('delete')} disabled={busy}>
              {busy ? t.auth.deleting : t.auth.deleteForGood}
            </Button>
            <Button variant="ghost" className={styles.small} onClick={() => setState({ status: 'idle' })} disabled={busy}>
              {t.auth.keep}
            </Button>
          </div>
        </fieldset>
      ) : (
        <>
          <div className={styles.buttons}>
            <Button
              variant="outline"
              className={styles.small}
              aria-describedby={hintId}
              onClick={() => void run('sign_out')}
              disabled={busy}
            >
              {busy ? t.auth.signingOut : t.auth.signOut}
            </Button>
            <Button
              ref={deleteButton}
              variant="ghost"
              className={styles.small}
              onClick={() => setState({ status: 'confirming' })}
              disabled={busy}
            >
              {t.auth.deleteAccount}
            </Button>
          </div>
          <p id={hintId} className={form.hint}>
            {t.auth.signOutHint}
          </p>
          <label className={form.check}>
            <input
              type="checkbox"
              checked={forgetProfile}
              onChange={(event) => setForgetProfile(event.target.checked)}
              aria-describedby={forgetId}
              disabled={busy}
            />
            <span>
              {t.auth.forgetProfile}
              <span id={forgetId} className={form.hint}>
                {t.auth.forgetProfileHint}
              </span>
            </span>
          </label>
        </>
      )}
      {state.status === 'error' && (
        <p className={form.error} role="alert">
          {state.message}
        </p>
      )}
    </section>
  )
}
