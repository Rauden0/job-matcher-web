import { z } from 'zod/mini'
import { CONDITIONS, CURRENCIES, EMPTY_PROFILE, HOURS, LEVELS, WORK_MODES, type Profile } from './profile'

export const STORAGE_KEY = 'jobmatcher.profile'

/**
 * Stored as `{ version, profile }`. Bump the version and add a step to `upgrade` whenever a
 * stored field is renamed or changes meaning. Adding a field needs neither: it gets its default
 * where it is missing, and a tab of an older release keeps it as stored (`saveProfile`).
 *
 * - v1: the bare profile object, must-haves under `mustUse`, a CV's unknown years as 0
 * - v2: wrapped and versioned, `mustUse` renamed to `mustHave`
 */
export const STORAGE_VERSION = 2

const empty = EMPTY_PROFILE

/** Each field falls back to its default on its own, so one bad value never loses the rest. */
const profileSchema: z.ZodMiniType<Profile> = z.object({
  // Anything but the API's id would be a 422 on every question instead of a 404 that forgets it.
  cvId: z.catch(z.nullable(z.guid()), empty.cvId),
  cvName: z.catch(z.nullable(z.string()), empty.cvName),
  cvExpiresAt: z.catch(z.nullable(z.string()), empty.cvExpiresAt),
  skills: z.catch(z.array(z.string()), empty.skills),
  years: z.catch(z.nullable(z.number().check(z.nonnegative())), empty.years),
  city: z.catch(z.string(), empty.city),
  cities: z.catch(z.array(z.string()), empty.cities),
  modes: z.catch(z.array(z.enum(WORK_MODES)), empty.modes),
  levels: z.catch(z.array(z.enum(LEVELS)), empty.levels),
  mustHave: z.catch(z.array(z.string()), empty.mustHave),
  mustHaveStrict: z.catch(z.boolean(), empty.mustHaveStrict),
  dealBreakers: z.catch(z.array(z.string()), empty.dealBreakers),
  hours: z.catch(z.array(z.enum(HOURS)), empty.hours),
  okWith: z.catch(z.array(z.enum(CONDITIONS)), empty.okWith),
  drivingLicence: z.catch(z.nullable(z.boolean()), empty.drivingLicence),
  salaryMin: z.catch(z.nullable(z.number().check(z.nonnegative())), empty.salaryMin),
  currency: z.catch(z.enum(CURRENCIES), empty.currency),
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Brings any stored shape to the latest profile fields, or null when it is not a profile. */
function upgrade(stored: unknown): Record<string, unknown> | null {
  if (!isRecord(stored)) return null
  if (!('version' in stored)) {
    // v1 stored the years a CV upload read, which were 0 for a CV without dates: a typed 0 cannot
    // be told apart, and an unknown filters nothing where a wrong 0 hides most listings.
    const { mustUse, years, ...rest } = stored
    return { ...rest, mustHave: mustUse, years: years === 0 ? null : years }
  }
  // v2, or a newer version written by a later release: read what still fits.
  return isRecord(stored.profile) ? stored.profile : null
}

export function parseStoredProfile(text: string | null): Profile {
  if (!text) return EMPTY_PROFILE
  let stored: unknown
  try {
    stored = JSON.parse(text)
  } catch {
    return EMPTY_PROFILE
  }
  const fields = upgrade(stored)
  return fields ? profileSchema.parse(fields) : EMPTY_PROFILE
}

/** `stored`: the profile as it is stored now, whose fields this release does not know are kept. */
export function serializeProfile(profile: Profile, stored: Record<string, unknown> = {}): string {
  return JSON.stringify({ version: STORAGE_VERSION, profile: { ...stored, ...profile } })
}

/** Storage can be missing or throw (private mode, quota, disabled cookies); the app then just forgets. */
export function loadProfile(): Profile {
  try {
    return parseStoredProfile(localStorage.getItem(STORAGE_KEY))
  } catch {
    return EMPTY_PROFILE
  }
}

/** A stored text's version (1 for the unversioned v1 shape, 0 when it is not a profile) and fields. */
function readStored(text: string | null): { version: number; fields: Record<string, unknown> } {
  const none = { version: 0, fields: {} }
  if (!text) return none
  try {
    const stored: unknown = JSON.parse(text)
    if (!isRecord(stored)) return none
    if (typeof stored.version !== 'number') return { version: 1, fields: {} }
    return { version: stored.version, fields: isRecord(stored.profile) ? stored.profile : {} }
  } catch {
    return none
  }
}

/**
 * Writes the profile unless storage already holds the same text, or a newer version than this
 * release knows: a tab left open from before a deploy must not drop the newer fields. Such a tab
 * keeps its edits until it closes. At the same version, fields a newer release added are kept
 * where they are, so tabs of two releases neither drop them nor write the profile back and forth.
 */
export function saveProfile(profile: Profile): void {
  try {
    const current = localStorage.getItem(STORAGE_KEY)
    const stored = readStored(current)
    if (stored.version > STORAGE_VERSION) return
    const text = serializeProfile(profile, stored.version === STORAGE_VERSION ? stored.fields : {})
    if (text !== current) localStorage.setItem(STORAGE_KEY, text)
  } catch {
    // Not persisted; the profile lives until the tab closes.
  }
}

export const SECTIONS_KEY = 'jobmatcher.profileSections'

/**
 * The profile sections the user opened or closed on a phone, for this tab only (sessionStorage),
 * as `{ version: 1, open: { [section]: boolean } }`.
 */
export function loadOpenSections(): Record<string, boolean> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(SECTIONS_KEY) ?? 'null')
    if (!isRecord(stored) || stored.version !== 1 || !isRecord(stored.open)) return {}
    return Object.fromEntries(Object.entries(stored.open).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
  } catch {
    return {}
  }
}

export function saveOpenSection(section: string, open: boolean): void {
  try {
    sessionStorage.setItem(SECTIONS_KEY, JSON.stringify({ version: 1, open: { ...loadOpenSections(), [section]: open } }))
  } catch {
    // Not kept: the section starts as it would on a first visit.
  }
}

export const THEME_KEY = 'jobmatcher.theme'
export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

/**
 * The colour theme picked in the account, stored as `{ version: 1, theme }`.
 * `features/theme/applyStoredTheme.ts` reads the same shape before the first paint, so a new
 * version needs a step there too.
 */
export const THEME_VERSION = 1

export function parseStoredTheme(text: string | null): Theme {
  try {
    const stored: unknown = JSON.parse(text ?? 'null')
    if (!isRecord(stored) || stored.version !== THEME_VERSION) return 'system'
    return THEMES.find((theme) => theme === stored.theme) ?? 'system'
  } catch {
    return 'system'
  }
}

export function loadTheme(): Theme {
  try {
    return parseStoredTheme(localStorage.getItem(THEME_KEY))
  } catch {
    return 'system'
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify({ version: THEME_VERSION, theme }))
  } catch {
    // Not kept: the next visit follows the system again.
  }
}
