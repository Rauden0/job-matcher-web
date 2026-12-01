import type { OwnCv } from '@/api/schemas'
import { t } from '@/i18n'
import { CV_GONE, cvYears, type Profile } from './profile'

/**
 * What the profile takes from the signed-in user's CVs on the API. The CV the profile names
 * stays when the account has it; otherwise the newest one is used, so a CV uploaded on another
 * device shows up here. Fields read from it only fill what is still empty, so edits made on
 * this device are kept. An account without the profile's CV means the API no longer has it.
 */
export function fromOwnCvs(current: Profile, cvs: OwnCv[]): Partial<Profile> {
  const named = current.cvId ? cvs.find((cv) => cv.cv_id === current.cvId) : undefined
  if (named) {
    // A profile stored before the API said when it deletes the CV learns the date here.
    const learned = named.expires_at && named.expires_at !== current.cvExpiresAt
    return learned ? { cvExpiresAt: named.expires_at } : {}
  }
  const newest = cvs.reduce<OwnCv | undefined>(
    (best, cv) => (!best || Date.parse(cv.created_at) > Date.parse(best.created_at) ? cv : best),
    undefined,
  )
  if (!newest) return current.cvId ? CV_GONE : {}
  const { skills, city } = newest.profile
  const years = cvYears(newest.profile)
  return {
    cvId: newest.cv_id,
    // GET /cv carries no file name; only the upload's own answer has one.
    cvName: t.cv.savedName,
    cvExpiresAt: newest.expires_at ?? null,
    ...(current.skills.length ? {} : { skills }),
    ...(current.years === null && years !== null ? { years } : {}),
    ...(current.city || !city ? {} : { city }),
    ...(current.cities.length || !city ? {} : { cities: [city] }),
  }
}
