import { useCallback, useEffect, useState } from 'react'
import { loadTheme, saveTheme, THEME_KEY, type Theme } from '@/features/profile/storage'

/** A picked theme goes on <html> as `data-theme`; without one the stylesheets follow the system. */
function applyTheme(theme: Theme) {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.dataset.theme = theme
}

/**
 * The colour theme picked in the account, stored and applied; a pick in another tab applies here
 * too. `applyStoredTheme.ts` has applied the stored one before the app started.
 */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setTheme] = useState(loadTheme)

  useEffect(() => applyTheme(theme), [theme])

  useEffect(() => {
    // A null key: another tab cleared the whole storage.
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) setTheme(loadTheme())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const pick = useCallback((next: Theme) => {
    saveTheme(next)
    setTheme(next)
  }, [])
  return [theme, pick]
}
