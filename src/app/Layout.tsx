import { BriefcaseBusiness, MessageCircle, Rows3, User, UserRound, X } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/Button'
import { AccountPanel } from '@/features/auth/AccountPanel'
import { Avatar } from '@/features/auth/Avatar'
import { LoginError } from '@/features/auth/LoginError'
import { SessionEnded } from '@/features/auth/SessionEnded'
import { useAuth } from '@/features/auth/useAuth'
import { EMPTY_PROFILE } from '@/features/profile/profile'
import type { Theme } from '@/features/profile/storage'
import { useOwnCvs } from '@/features/profile/useOwnCvs'
import { useProfile } from '@/features/profile/useProfile'
import { ThemeSwitch } from '@/features/theme/ThemeSwitch'
import { useTheme } from '@/features/theme/useTheme'
import { useFileDropGuard } from '@/hooks/useFileDropGuard'
import { t } from '@/i18n'
import styles from './Layout.module.css'
import { PageLoading } from './PageLoading'

const LINKS = [
  { to: '/', label: t.app.nav.profile, icon: User, end: true },
  { to: '/matches', label: t.app.nav.matches, icon: Rows3, end: false },
  { to: '/assistant', label: t.app.nav.assistant, icon: MessageCircle, end: false },
]

/** The part of the path that names the page: `/matches/12` is still the matches page. */
const section = (pathname: string) => pathname.split('/')[1] ?? ''

function Brand() {
  return (
    <span className={styles.brand}>
      <span className={styles.logo} aria-hidden="true">
        <BriefcaseBusiness size={17} strokeWidth={2.2} />
      </span>
      {t.appName}
    </span>
  )
}

/**
 * Wide screens: a sidebar with the navigation, and the account and colour theme at its foot.
 * Narrow screens: a top bar with the account button and a tab bar at the bottom.
 */
export function Layout() {
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const shownSection = useRef(section(pathname))
  const { session, refreshes } = useAuth()
  const { update } = useProfile()
  const [theme, setTheme] = useTheme()
  useOwnCvs(session.status === 'signed_in', refreshes)
  useFileDropGuard()
  // The account's CV is out of reach once signed out (useOwnCvs). What was read from it and the
  // filters stay in this browser unless the user asked for them to go.
  const onSignedOut = (forgetProfile: boolean) => {
    if (forgetProfile) update(EMPTY_PROFILE)
  }

  // After client-side navigation to another page, move focus to it as a full page load would.
  useEffect(() => {
    const now = section(pathname)
    if (shownSection.current === now) return
    shownSection.current = now
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className={styles.shell}>
      <a href="#main" className="skip-link">
        {t.app.skipLink}
      </a>
      <header className={styles.topbar}>
        <Brand />
        <AccountSheet onSignedOut={onSignedOut} theme={theme} onTheme={setTheme} />
      </header>
      <div className={styles.sidebar}>
        <div className={styles.sidebarBrand}>
          <Brand />
        </div>
        <nav aria-label={t.app.mainNav} className={styles.nav}>
          <ul className={styles.links}>
            {LINKS.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
                >
                  <Icon size={18} aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.sidebarAccount}>
          {/* Signed out here, the panel's buttons are gone: focus goes to the page. */}
          <AccountPanel
            onSignedOut={(forgetProfile) => {
              onSignedOut(forgetProfile)
              main.current?.focus()
            }}
          />
          <ThemeSwitch theme={theme} onChange={setTheme} />
        </div>
      </div>
      <main id="main" ref={main} tabIndex={-1} className={styles.content}>
        <LoginError />
        <SessionEnded />
        {/* Only a page loaded first shows this: moving to another keeps the current one until it is in. */}
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}

interface AccountSheetProps {
  onSignedOut: (forgetProfile: boolean) => void
  theme: Theme
  onTheme: (theme: Theme) => void
}

/** The narrow screens' account: a button in the top bar that opens the panel and the theme as a sheet. */
function AccountSheet({ onSignedOut, theme, onTheme }: AccountSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const { session } = useAuth()

  const show = () => {
    setOpen(true)
    dialog.current?.showModal()
  }
  const close = () => dialog.current?.close()

  return (
    <>
      <button type="button" className={styles.accountButton} aria-label={t.app.openAccount} aria-haspopup="dialog" onClick={show}>
        {session.status === 'signed_in' ? <Avatar user={session.user} size={28} /> : <UserRound size={20} aria-hidden="true" />}
      </button>
      <dialog
        ref={dialog}
        className={styles.sheet}
        aria-label={t.app.account}
        // Escape closes it natively, as does the close button.
        onClose={() => setOpen(false)}
      >
        <div className={styles.sheetHead}>
          <span className={styles.sheetTitle}>{t.app.account}</span>
          <Button variant="ghost" aria-label={t.app.closeAccount} onClick={close}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
        {open && (
          <div className={styles.sheetBody}>
            <AccountPanel
              onSignedOut={(forgetProfile) => {
                close()
                onSignedOut(forgetProfile)
              }}
            />
            <ThemeSwitch theme={theme} onChange={onTheme} />
          </div>
        )}
      </dialog>
    </>
  )
}
