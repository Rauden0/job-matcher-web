import { describe, expect, it } from 'vitest'
import { avatarUrl, initial, loginErrorMessage } from './account'

describe('avatarUrl', () => {
  it('keeps https pictures from Google and GitHub', () => {
    expect(avatarUrl('https://lh3.googleusercontent.com/a/abc=s96-c')).toBe('https://lh3.googleusercontent.com/a/abc=s96-c')
    expect(avatarUrl('https://avatars.githubusercontent.com/u/1?v=4')).toBe('https://avatars.githubusercontent.com/u/1?v=4')
  })

  it('drops anything else', () => {
    for (const value of [
      null,
      '',
      'not a url',
      'http://lh3.googleusercontent.com/a/abc',
      'https://evil.test/a.png',
      'https://googleusercontent.com.evil.test/a.png',
      'https://user@avatars.githubusercontent.com/u/1',
      'https://avatars.githubusercontent.com:8443/u/1',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
    ]) {
      expect(avatarUrl(value)).toBeNull()
    }
  })
})

describe('initial', () => {
  it('takes the first letter, also beyond ASCII', () => {
    expect(initial(' jana')).toBe('J')
    expect(initial('Šárka')).toBe('Š')
    expect(initial('')).toBe('?')
  })
})

describe('loginErrorMessage', () => {
  it('explains known codes and falls back for the rest', () => {
    expect(loginErrorMessage('access_denied')).toBe('Přihlášení bylo zrušeno.')
    expect(loginErrorMessage('something_new')).toBe('Přihlášení se nepovedlo. Zkuste to znovu.')
    expect(loginErrorMessage('constructor')).toBe('Přihlášení se nepovedlo. Zkuste to znovu.')
  })
})
