import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Profile } from './profile'
import { loadProfile, parseStoredProfile, saveProfile, STORAGE_KEY } from './storage'
import { ProfileContext, type ProfileChanges } from './useProfile'

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(loadProfile)
  // The profile as another tab saved it: already stored, so writing it back could only echo.
  const heard = useRef<Profile | null>(null)

  useEffect(() => {
    if (profile !== heard.current) saveProfile(profile)
  }, [profile])

  // Keeps tabs in step: another tab's save arrives here as a storage event.
  useEffect(() => {
    // A null key: another tab cleared the whole storage (site data deleted, localStorage.clear()).
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      heard.current = parseStoredProfile(event.key === null ? null : event.newValue)
      setProfile(heard.current)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const update = useCallback(
    (changes: ProfileChanges) =>
      setProfile((current) => ({ ...current, ...(typeof changes === 'function' ? changes(current) : changes) })),
    [],
  )
  const value = useMemo(() => ({ profile, update }), [profile, update])
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}
