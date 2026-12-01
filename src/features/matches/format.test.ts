import { describe, expect, it } from 'vitest'
import { daysAgo, formatSalary, listingUrl, siteOf } from './format'

describe('listingUrl', () => {
  it.each(['https://jobs.example/1', 'http://jobs.example/a?b=c'])('keeps %s', (url) => {
    expect(listingUrl(url)).toBe(url)
  })

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '/jobs/1',
    '//evil.example/x',
    '',
  ])('drops %j', (url) => {
    expect(listingUrl(url)).toBeNull()
  })
})

describe('formatSalary', () => {
  it('reads like a Czech listing', () => {
    expect(formatSalary(38000, 45000, 'CZK')).toMatch(/^38\D000–45\D000 Kč$/)
    expect(formatSalary(2000, null, 'EUR')).toMatch(/^od 2\D000 €$/)
    expect(formatSalary(null, 900, null)).toBe('do 900')
    expect(formatSalary(null, null, 'CZK')).toBeNull()
  })
})

describe('daysAgo', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it.each([
    ['2026-11-28T08:00:00Z', 'dnes'],
    ['2026-11-27T08:00:00Z', 'včera'],
    ['2026-11-24T08:00:00Z', 'před 4 dny'],
    ['nonsense', 'neznámo kdy'],
  ])('says %s as %s', (iso, text) => {
    expect(daysAgo(iso, now)).toBe(text)
  })
})

describe('siteOf', () => {
  it('names the site without www', () => {
    expect(siteOf('https://www.jobs.cz/rpd/1/')).toBe('jobs.cz')
  })
})
