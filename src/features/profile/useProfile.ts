import { createContext, useContext } from 'react'
import type { Profile } from './profile'

export type ProfileChanges = Partial<Profile> | ((current: Profile) => Partial<Profile>)

export interface ProfileState {
  profile: Profile
  /** Merges changes into the profile; pass a function to compute them from the current one. */
  update: (changes: ProfileChanges) => void
}

export const ProfileContext = createContext<ProfileState | null>(null)

export function useProfile(): ProfileState {
  const state = useContext(ProfileContext)
  if (!state) throw new Error('useProfile must be used inside ProfileProvider')
  return state
}
