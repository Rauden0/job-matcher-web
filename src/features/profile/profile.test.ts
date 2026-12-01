import { describe, expect, it } from 'vitest'
import { expiryDate } from './profile'

describe('expiryDate', () => {
  it('is the time the API gave', () => {
    expect(expiryDate('2026-12-01T10:00:00.123456Z')?.toISOString()).toBe('2026-12-01T10:00:00.123Z')
  })

  it.each([null, '', 'yesterday'])('is unknown for %j', (value) => {
    expect(expiryDate(value)).toBeNull()
  })
})
