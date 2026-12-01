import { describe, expect, it } from 'vitest'
import { formatWait, parseRetryAfter } from './errors'

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')

  it.each([
    [null, null],
    ['', null],
    ['0', null],
    ['30', 30],
    [' 7 ', 7],
    ['-5', null],
    ['soon', null],
    ['Sat, 28 Nov 2026 12:01:30 GMT', 90],
    ['Sat, 28 Nov 2026 11:59:00 GMT', null],
  ])('reads %o as %o', (value, seconds) => {
    expect(parseRetryAfter(value, now)).toBe(seconds)
  })
})

describe('formatWait', () => {
  it.each([
    [12, '12 s'],
    [59, '59 s'],
    [60, '1 min'],
    [61, '2 min'],
    [3600, '1 h'],
    [5400, '2 h'],
  ])('formats %i s as %s', (seconds, text) => {
    expect(formatWait(seconds)).toBe(text)
  })
})
