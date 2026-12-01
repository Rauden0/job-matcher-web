import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE, type Profile } from '@/features/profile/profile'
import {
  hasSearchTerms,
  listingFlags,
  searchQuery,
  seniorityLabel,
  skillGaps,
  searchCities,
  toSearchParams,
  dealBreakersIn,
} from './matching'

const withProfile = (changes: Partial<Profile>): Profile => ({ ...EMPTY_PROFILE, ...changes })

describe('searchQuery', () => {
  it('puts must-haves first, then up to eight skills, without duplicates', () => {
    const profile = withProfile({
      mustHave: ['haccp', 'cooking'],
      skills: ['cooking', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'],
    })
    expect(searchQuery(profile)).toBe('haccp cooking s1 s2 s3 s4 s5 s6 s7')
  })

  it('stays within the 500 characters the API accepts, dropping whole terms', () => {
    const query = searchQuery(withProfile({ mustHave: Array.from({ length: 60 }, (_, i) => `skill-${i}`) }))
    expect(query.length).toBeLessThanOrEqual(500)
    expect(query.endsWith('skill-')).toBe(false)
  })
})

describe('hasSearchTerms', () => {
  it('needs a query of at least two characters', () => {
    expect(hasSearchTerms(EMPTY_PROFILE)).toBe(false)
    expect(hasSearchTerms(withProfile({ skills: ['c'] }))).toBe(false)
    expect(hasSearchTerms(withProfile({ skills: ['c#'] }))).toBe(true)
    // Two UTF-16 units, but one character to the API.
    expect(hasSearchTerms(withProfile({ skills: ['😀'] }))).toBe(false)
  })
})

describe('toSearchParams', () => {
  it('maps modes, levels and the first city to API filters', () => {
    const params = toSearchParams(
      withProfile({ skills: ['welding'], modes: ['remote', 'onsite'], levels: ['junior', 'lead'], cities: ['Ostrava', 'Brno'] }),
    )
    expect(params).toEqual({
      q: 'welding',
      remote_policy: ['remote_country', 'remote_region', 'remote_global', 'onsite'],
      seniority: ['junior', 'staff'],
      city: 'Ostrava',
      max_years_required: undefined,
      tech: undefined,
      k: 30,
    })
  })

  it('sends the CV when the profile has one', () => {
    expect(toSearchParams(withProfile({ skills: ['welding'], cvId: 'cv-uuid' })).cv_id).toBe('cv-uuid')
    expect(toSearchParams(withProfile({ skills: ['welding'] })).cv_id).toBeUndefined()
  })

  it('searches where you are based when no city is picked', () => {
    expect(toSearchParams(withProfile({ city: ' Brno ' })).city).toBe('Brno')
    expect(toSearchParams(withProfile({ city: 'Brno', cities: ['Ostrava'] })).city).toBe('Ostrava')
    expect(searchCities(withProfile({ city: 'brno', cities: ['Ostrava', 'Brno'] }))).toEqual(['Ostrava', 'Brno'])
    expect(searchCities(withProfile({ city: 'Zlín', cities: ['Ostrava'] }))).toEqual(['Ostrava', 'Zlín'])
    expect(toSearchParams(withProfile({ city: '  ' })).city).toBeUndefined()
  })

  it('leaves out listings asking for more years than the profile has, within the API bound', () => {
    expect(toSearchParams(withProfile({ years: 3.5 })).max_years_required).toBe(4)
    expect(toSearchParams(withProfile({ years: 0 })).max_years_required).toBe(0)
    expect(toSearchParams(withProfile({ years: 45 })).max_years_required).toBe(30)
    expect(toSearchParams(withProfile({ years: null })).max_years_required).toBeUndefined()
  })

  it('sends no level filter for every level, so internships are not dropped', () => {
    // job-matcher search/hybrid.py: any seniority also excludes intern, trainee, stáž and
    // graduate titles.
    expect(toSearchParams(withProfile({ skills: ['welding'] })).seniority).toBeUndefined()
    expect(toSearchParams(withProfile({ levels: ['lead', 'senior', 'junior', 'medior'] })).seniority).toBeUndefined()
    expect(toSearchParams(withProfile({ levels: ['junior', 'medior', 'senior'] })).seniority).toEqual(['junior', 'medior', 'senior'])
  })

  it("keeps the tech filter and the city within the API's limits", () => {
    // job-matcher api/routes/jobs.py: tech max 10 values of 50 characters, city max 100.
    const many = Array.from({ length: 12 }, (_, index) => `skill ${index}`)
    const long = 'x'.repeat(51)
    const params = toSearchParams(withProfile({ mustHave: [long, ...many], mustHaveStrict: true, cities: ['B'.repeat(150)] }))
    expect(params.tech).toEqual(many.slice(0, 10))
    expect(params.city).toBe('B'.repeat(100))
    expect(toSearchParams(withProfile({ mustHave: [long], mustHaveStrict: true })).tech).toBeUndefined()
    const emoji = '😀'.repeat(50)
    expect(toSearchParams(withProfile({ mustHave: [emoji], mustHaveStrict: true })).tech).toEqual([emoji])
  })

  it('sends must-haves as the tech filter only when strict', () => {
    expect(toSearchParams(withProfile({ mustHave: ['sql'] })).tech).toBeUndefined()
    expect(toSearchParams(withProfile({ mustHave: ['sql'], mustHaveStrict: true })).tech).toEqual(['sql'])
  })

  it('sends the deal-breakers as exclude', () => {
    expect(toSearchParams(withProfile({ dealBreakers: ['noční směny', 'call centrum'] })).exclude).toEqual([
      'noční směny',
      'call centrum',
    ])
    expect(toSearchParams(withProfile({ dealBreakers: [] })).exclude).toBeUndefined()
  })

  it("keeps the deal-breakers within the API's limits, never cutting one short", () => {
    // job-matcher search/hybrid.py: exclude max 20 terms of 1 to 50 characters.
    const many = Array.from({ length: 22 }, (_, index) => `term ${index}`)
    const long = 'x'.repeat(51)
    expect(toSearchParams(withProfile({ dealBreakers: ['', '  ', long, ...many] })).exclude).toEqual(many.slice(0, 20))
    expect(toSearchParams(withProfile({ dealBreakers: [' nights ', 'nights', '  '] })).exclude).toEqual(['nights'])
    expect(toSearchParams(withProfile({ dealBreakers: [long, ' '] })).exclude).toBeUndefined()
    const emoji = '😀'.repeat(50)
    expect(toSearchParams(withProfile({ dealBreakers: [emoji] })).exclude).toEqual([emoji])
  })
})

describe('dealBreakersIn', () => {
  it('names the terms a text mentions, as the profile spells them', () => {
    expect(dealBreakersIn('Work in three SHIFTS, nights included', ['Shifts', 'nights', 'call centre', ' '])).toEqual(['Shifts', 'nights'])
  })
})

describe('skillGaps', () => {
  it('takes what is missing from the API when it sent a fit', () => {
    const fit = { missing_required: ['ARIP'], years_gap: null }
    expect(skillGaps(['patient care'], ['patient care', 'IV cannulation', 'arip'], fit)).toEqual({
      have: ['patient care', 'IV cannulation'],
      missing: ['ARIP'],
    })
  })

  it('splits listed skills into known and missing, ignoring case', () => {
    expect(skillGaps(['Patient Care'], ['patient care', 'IV cannulation'])).toEqual({
      have: ['patient care'],
      missing: ['IV cannulation'],
    })
  })
})

describe('listingFlags', () => {
  it('finds Czech and English mentions and marks clashes with the profile', () => {
    const profile = withProfile({ okWith: ['weekends'], hours: ['part_time'], drivingLicence: false })
    const flags = listingFlags('Hledáme na plný úvazek, třísměnný provoz, víkendy. Řidičský průkaz sk. B.', profile)
    expect(flags).toEqual([
      { label: 'Plný úvazek', clashes: true },
      { label: 'Směnný provoz', clashes: true },
      { label: 'Víkendy', clashes: false },
      { label: 'Řidičský průkaz', clashes: true },
    ])
  })

  it('does not flag a licence when the profile does not say', () => {
    expect(listingFlags("driver's licence required", EMPTY_PROFILE)).toEqual([{ label: 'Řidičský průkaz', clashes: false }])
  })
})

describe('seniorityLabel', () => {
  it('reads API seniorities in UI words and passes unknown ones through', () => {
    expect(seniorityLabel('staff')).toBe('Vedoucí')
    expect(seniorityLabel('medior')).toBe('Zkušený')
    expect(seniorityLabel('principal')).toBe('principal')
  })
})
