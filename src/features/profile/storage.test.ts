import { describe, expect, it, vi } from 'vitest'
import { EMPTY_PROFILE, type Profile } from './profile'
import {
  loadProfile,
  loadTheme,
  parseStoredProfile,
  parseStoredTheme,
  saveProfile,
  saveTheme,
  serializeProfile,
  STORAGE_KEY,
  STORAGE_VERSION,
  THEME_KEY,
} from './storage'

const profile: Profile = {
  ...EMPTY_PROFILE,
  cvId: 'c0ffee00-0000-4000-8000-000000000001',
  cvName: 'cv.txt',
  skills: ['forklift'],
  years: 3,
  cities: ['Brno'],
  modes: ['onsite'],
  mustHave: ['haccp'],
  salaryMin: 30000,
  currency: 'EUR',
}

describe('profile storage', () => {
  it('round-trips the current version', () => {
    const text = serializeProfile(profile)
    expect(JSON.parse(text)).toMatchObject({ version: STORAGE_VERSION })
    expect(parseStoredProfile(text)).toEqual(profile)
  })

  it('upgrades a v1 profile, renaming mustUse to mustHave', () => {
    const v1 = { cvId: 'c0ffee00-0000-4000-8000-000000000001', skills: ['forklift'], mustUse: ['haccp', 'first aid'], levels: ['junior'] }
    expect(parseStoredProfile(JSON.stringify(v1))).toEqual({
      ...EMPTY_PROFILE,
      cvId: 'c0ffee00-0000-4000-8000-000000000001',
      skills: ['forklift'],
      mustHave: ['haccp', 'first aid'],
      levels: ['junior'],
    })
  })

  it('reads the 0 years a v1 CV upload stored as unknown, and keeps a 0 typed since', () => {
    const v1 = { cvId: 'c0ffee00-0000-4000-8000-000000000001', skills: ['forklift'], years: 0 }
    expect(parseStoredProfile(JSON.stringify(v1)).years).toBeNull()
    expect(parseStoredProfile(JSON.stringify({ ...v1, years: 2 })).years).toBe(2)
    expect(parseStoredProfile(serializeProfile({ ...profile, years: 0 })).years).toBe(0)
  })

  it('replaces only the fields that are invalid', () => {
    const stored = {
      version: 2,
      profile: { ...profile, years: -2, modes: ['remote', 'teleport'], currency: 'USD', skills: 'forklift' },
    }
    expect(parseStoredProfile(JSON.stringify(stored))).toEqual({
      ...profile,
      years: EMPTY_PROFILE.years,
      modes: EMPTY_PROFILE.modes,
      currency: EMPTY_PROFILE.currency,
      skills: EMPTY_PROFILE.skills,
    })
  })

  it('forgets a CV id that is not a UUID', () => {
    expect(parseStoredProfile(serializeProfile({ ...profile, cvId: 'cv-1' }))).toEqual({ ...profile, cvId: null })
  })

  it('reads what still fits from a newer version', () => {
    const stored = { version: 99, profile: { ...profile, somethingNew: true } }
    expect(parseStoredProfile(JSON.stringify(stored))).toEqual(profile)
  })

  it.each([null, '', 'not json', '42', '[]', '{"version":2}'])('falls back to the empty profile for %j', (text) => {
    expect(parseStoredProfile(text)).toEqual(EMPTY_PROFILE)
  })

  it('saves to and loads from localStorage', () => {
    saveProfile(profile)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(serializeProfile(profile))
    expect(loadProfile()).toEqual(profile)
  })

  it('never overwrites a profile saved by a newer version', () => {
    const newer = JSON.stringify({ version: STORAGE_VERSION + 1, profile: { ...profile, somethingNew: true } })
    localStorage.setItem(STORAGE_KEY, newer)
    saveProfile({ ...loadProfile(), skills: ['welding'] })
    expect(localStorage.getItem(STORAGE_KEY)).toBe(newer)
  })

  it('keeps the fields a newer release added at the same version', () => {
    const newer = { version: STORAGE_VERSION, profile: { ...profile, addedLater: { on: true } } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newer))
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    try {
      saveProfile(loadProfile())
      expect(setItem).not.toHaveBeenCalled()
      saveProfile({ ...loadProfile(), skills: ['welding'] })
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
        ...newer,
        profile: { ...newer.profile, skills: ['welding'] },
      })
    } finally {
      setItem.mockRestore()
    }
  })

  it('drops what is left of an older shape', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...profile, mustUse: ['haccp'] }))
    saveProfile(loadProfile())
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('mustUse')
  })

  it('writes only when the stored text changes', () => {
    saveProfile(profile)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    try {
      saveProfile({ ...profile })
      expect(setItem).not.toHaveBeenCalled()
      saveProfile({ ...profile, skills: ['welding'] })
      expect(setItem).toHaveBeenCalledTimes(1)
    } finally {
      setItem.mockRestore()
    }
  })

  it('survives storage that throws', () => {
    const failing = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', { value: failing, configurable: true })
    try {
      expect(() => saveProfile(profile)).not.toThrow()
      expect(loadProfile()).toEqual(EMPTY_PROFILE)
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original)
    }
  })
})

describe('theme storage', () => {
  it('stores the picked theme versioned and reads it back', () => {
    saveTheme('dark')
    expect(JSON.parse(localStorage.getItem(THEME_KEY) ?? '')).toEqual({ version: 1, theme: 'dark' })
    expect(loadTheme()).toBe('dark')
    saveTheme('system')
    expect(loadTheme()).toBe('system')
  })

  it('follows the system for nothing stored, another shape or a newer version', () => {
    expect(loadTheme()).toBe('system')
    expect(parseStoredTheme('dark')).toBe('system')
    expect(parseStoredTheme(JSON.stringify({ version: 1, theme: 'sepia' }))).toBe('system')
    expect(parseStoredTheme(JSON.stringify({ version: 2, theme: 'dark' }))).toBe('system')
  })

  it('survives storage that throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => saveTheme('dark')).not.toThrow()
    expect(loadTheme()).toBe('system')
  })
})
