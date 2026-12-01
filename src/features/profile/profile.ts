import type { CvProfile } from '@/api/schemas'
import { t } from '@/i18n'

export const WORK_MODES = ['remote', 'hybrid', 'onsite'] as const
export const LEVELS = ['junior', 'medior', 'senior', 'lead'] as const
export const HOURS = ['full_time', 'part_time'] as const
export const CONDITIONS = ['shifts', 'nights', 'weekends'] as const
export const CURRENCIES = ['CZK', 'EUR'] as const

export type WorkMode = (typeof WORK_MODES)[number]
export type Level = (typeof LEVELS)[number]
export type Hours = (typeof HOURS)[number]
export type Condition = (typeof CONDITIONS)[number]
export type Currency = (typeof CURRENCIES)[number]

export interface Profile {
  /**
   * The API's id for the uploaded CV. It is only usable together with the API's session cookie
   * of the browser that uploaded it, so it is not a secret. Null with a `cvName` left means the
   * API no longer has the CV (retention, or another browser's cookie).
   */
  cvId: string | null
  cvName: string | null
  /** When the API deletes the CV (ISO 8601), as the API said; null when it did not say. */
  cvExpiresAt: string | null
  skills: string[]
  years: number | null
  city: string
  cities: string[]
  modes: WorkMode[]
  levels: Level[]
  mustHave: string[]
  /** Also send must-haves as the API's tech filter, which drops listings naming none of them. */
  mustHaveStrict: boolean
  dealBreakers: string[]
  /** Hours, conditions and licence are not search filters: listings are checked by their text. */
  hours: Hours[]
  okWith: Condition[]
  drivingLicence: boolean | null
  salaryMin: number | null
  currency: Currency
}

export const EMPTY_PROFILE: Profile = {
  cvId: null,
  cvName: null,
  cvExpiresAt: null,
  skills: [],
  years: null,
  city: '',
  cities: [],
  // Every mode and level to start with: most jobs outside offices are on-site, and many
  // listings never state a level at all.
  modes: [...WORK_MODES],
  levels: [...LEVELS],
  mustHave: [],
  mustHaveStrict: false,
  dealBreakers: [],
  hours: [...HOURS],
  okWith: [...CONDITIONS],
  drivingLicence: null,
  salaryMin: null,
  currency: 'CZK',
}

/** How each level reads in the UI; the API keeps its own names (lead is "staff" there). */
export const LEVEL_LABELS: Record<Level, string> = t.profile.levels

export const DAY_MS = 86_400_000

/** The date in a stored `cvExpiresAt`, or null when there is none or it is not a date. */
export function expiryDate(expiresAt: string | null): Date | null {
  if (!expiresAt) return null
  const time = Date.parse(expiresAt)
  return Number.isNaN(time) ? null : new Date(time)
}

/** The API no longer has the CV: keep its name so the profile can say which one to upload again. */
export const CV_GONE: Partial<Profile> = { cvId: null, cvExpiresAt: null }

/** The user deleted the CV: nothing of it is left to name. Skills read from it stay. */
export const CV_DELETED: Partial<Profile> = { cvId: null, cvName: null, cvExpiresAt: null }

/**
 * The years of experience a CV states, or null. The API says null when it finds no employment
 * dates, and CVs it stored before that read 0; taken as "no experience", either would become a
 * filter hiding every listing that asks for any.
 */
export function cvYears(read: CvProfile): number | null {
  const years = read.years_experience
  return years !== null && years > 0 ? years : null
}

/** A number input's value as a non-negative number, or null when empty or invalid. */
export function nonNegative(value: string): number | null {
  if (value.trim() === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(0, number) : null
}
