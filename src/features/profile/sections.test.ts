import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE } from './profile'
import { sectionFilled, type ProfileSectionId } from './sections'

describe('sectionFilled', () => {
  it('counts a new profile as empty in every section', () => {
    const sections: ProfileSectionId[] = ['where', 'needs', 'pay']
    expect(sections.map((section) => sectionFilled(EMPTY_PROFILE, section))).toEqual([false, false, false])
  })

  it('counts a field changed from its default as filled', () => {
    expect(sectionFilled({ ...EMPTY_PROFILE, cities: ['Brno'] }, 'where')).toBe(true)
    expect(sectionFilled({ ...EMPTY_PROFILE, modes: ['remote'] }, 'where')).toBe(true)
    expect(sectionFilled({ ...EMPTY_PROFILE, drivingLicence: false }, 'where')).toBe(true)
    expect(sectionFilled({ ...EMPTY_PROFILE, dealBreakers: ['noční směny'] }, 'needs')).toBe(true)
    expect(sectionFilled({ ...EMPTY_PROFILE, salaryMin: 30000 }, 'pay')).toBe(true)
    expect(sectionFilled({ ...EMPTY_PROFILE, salaryMin: 30000 }, 'where')).toBe(false)
  })

  it('takes every option picked again, in another order, as the default', () => {
    expect(sectionFilled({ ...EMPTY_PROFILE, modes: ['hybrid', 'onsite', 'remote'] }, 'where')).toBe(false)
  })
})
