import { EMPTY_PROFILE, type Profile } from './profile'

/** The profile page's sections after the CV card, by the fields each one edits. */
const SECTION_FIELDS = {
  where: ['cities', 'modes', 'levels', 'hours', 'okWith', 'drivingLicence'],
  needs: ['mustHave', 'mustHaveStrict', 'dealBreakers'],
  pay: ['salaryMin', 'currency'],
} as const satisfies Record<string, readonly (keyof Profile)[]>

export type ProfileSectionId = keyof typeof SECTION_FIELDS

// Picks are kept in the order they were made: unticking and ticking one again changes nothing.
const same = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((item) => b.includes(item)) : a === b

/** Whether the user put anything into a section: one of its fields differs from a new profile's. */
export function sectionFilled(profile: Profile, section: ProfileSectionId): boolean {
  return SECTION_FIELDS[section].some((field) => !same(profile[field], EMPTY_PROFILE[field]))
}
