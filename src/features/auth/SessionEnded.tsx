import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/Button'
import { t } from '@/i18n'
import { ProviderButtons } from './ProviderButtons'
import { useAuth } from './useAuth'

/** Why the user is signed out all of a sudden, with the way back in; until dismissed. */
export function SessionEnded() {
  const { sessionEnded, dismissSessionEnded } = useAuth()
  if (!sessionEnded) return null

  return (
    <ErrorNotice title={t.auth.sessionEndedTitle} message={t.auth.sessionEnded}>
      <ProviderButtons compact />
      <Button variant="ghost" onClick={dismissSessionEnded}>
        {t.common.dismiss}
      </Button>
    </ErrorNotice>
  )
}
