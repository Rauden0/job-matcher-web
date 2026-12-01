import { describe, expect, it } from 'vitest'
import type { OwnCv } from '@/api/schemas'
import { ownCvs } from '@/test/fixtures'
import { fromOwnCvs } from './ownCvs'
import { EMPTY_PROFILE } from './profile'

const [warehouse] = ownCvs as [OwnCv]
const older: OwnCv = {
  ...warehouse,
  cv_id: '11111111-2222-4333-8444-555555555555',
  created_at: '2026-11-01T08:00:00Z',
  expires_at: '2026-12-01T08:00:00Z',
}

describe('fromOwnCvs', () => {
  it('keeps the CV the profile names when the account has it', () => {
    const current = { ...EMPTY_PROFILE, cvId: older.cv_id, cvExpiresAt: older.expires_at ?? null }
    expect(fromOwnCvs(current, [warehouse, older])).toEqual({})
  })

  it('takes when the API deletes the CV the profile names, for a profile stored without it', () => {
    expect(fromOwnCvs({ ...EMPTY_PROFILE, cvId: older.cv_id }, [warehouse, older])).toEqual({
      cvExpiresAt: '2026-12-01T08:00:00Z',
    })
    const fromOlderApi = { ...older, expires_at: undefined }
    expect(fromOwnCvs({ ...EMPTY_PROFILE, cvId: older.cv_id }, [fromOlderApi])).toEqual({})
  })

  it('takes the newest CV into an empty profile', () => {
    expect(fromOwnCvs(EMPTY_PROFILE, [older, warehouse])).toEqual({
      cvId: warehouse.cv_id,
      cvName: 'Uložené CV',
      cvExpiresAt: '2026-12-25T08:00:00Z',
      skills: ['forklift', 'warehouse'],
      years: 6,
      city: 'Ostrava',
      cities: ['Ostrava'],
    })
  })

  it('fills only what is empty, and names a CV without a file', () => {
    const current = { ...EMPTY_PROFILE, skills: ['cooking'], years: 2, city: 'Brno', cities: ['Brno'] }
    expect(fromOwnCvs(current, [older])).toEqual({ cvId: older.cv_id, cvName: 'Uložené CV', cvExpiresAt: older.expires_at })
  })

  // null is how the API says a CV states no experience; CVs stored before that read 0.
  it.each([null, 0])('takes no years from a CV without dates (%j)', (years) => {
    const undated: OwnCv = { ...warehouse, profile: { ...warehouse.profile, years_experience: years } }
    expect(fromOwnCvs(EMPTY_PROFILE, [undated])).not.toHaveProperty('years')
  })

  it('forgets a CV the account no longer has', () => {
    expect(fromOwnCvs({ ...EMPTY_PROFILE, cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'old.txt' }, [])).toEqual({
      cvId: null,
      cvExpiresAt: null,
    })
    expect(fromOwnCvs(EMPTY_PROFILE, [])).toEqual({})
  })
})
