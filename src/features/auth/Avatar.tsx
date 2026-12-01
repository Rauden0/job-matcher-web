import { useState } from 'react'
import type { SignedInUser } from '@/api/schemas'
import { t } from '@/i18n'
import { avatarUrl, initial } from './account'
import styles from './AccountPanel.module.css'

/** The provider's picture of the user, or their initial when there is none or it failed. */
export function Avatar({ user, size = 32 }: { user: SignedInUser; size?: number }) {
  const picture = avatarUrl(user.avatar_url)
  const [brokenPicture, setBrokenPicture] = useState<string | null>(null)
  const name = user.name ?? t.auth.unnamed
  return picture && brokenPicture !== picture ? (
    <img
      src={picture}
      alt=""
      width={size}
      height={size}
      className={styles.avatar}
      referrerPolicy="no-referrer"
      onError={() => setBrokenPicture(picture)}
    />
  ) : (
    <span className={styles.avatar} aria-hidden="true">
      {initial(name)}
    </span>
  )
}
