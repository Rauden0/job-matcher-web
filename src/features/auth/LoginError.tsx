import { useSearchParams } from 'react-router'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/Button'
import { t } from '@/i18n'
import { loginErrorMessage } from './account'

/** Why the sign-in the API just sent the user back from failed (`?login_error=`), until dismissed. */
export function LoginError() {
  const [params, setParams] = useSearchParams()
  const code = params.get('login_error')
  if (code === null) return null

  const dismiss = () =>
    setParams(
      (current) => {
        current.delete('login_error')
        return current
      },
      { replace: true },
    )

  return (
    <ErrorNotice title={t.auth.loginErrorTitle} message={loginErrorMessage(code)}>
      <Button variant="ghost" onClick={dismiss}>
        {t.common.dismiss}
      </Button>
    </ErrorNotice>
  )
}
