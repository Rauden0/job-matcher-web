import { describe, expect, it } from 'vitest'
import { cs, plural } from './cs'

describe('plural', () => {
  it('picks the Czech form for whole numbers', () => {
    expect([0, 1, 2, 4, 5, 22].map((count) => plural(count, 'rok', 'roky', 'let'))).toEqual(['let', 'rok', 'roky', 'roky', 'let', 'let'])
  })

  it('gives a decimal the genitive singular when there is one', () => {
    expect(plural(2.5, 'rok', 'roky', 'let', 'roku')).toBe('roku')
    expect(plural(1.5, 'dovednost', 'dovednosti', 'dovedností')).toBe('dovedností')
    expect(cs.cv.yearsCount(2.5)).toBe('2,5 roku praxe')
    expect(cs.matches.yearsGap(0.5)).toBe('Chce o 0,5 roku praxe víc')
  })
})
