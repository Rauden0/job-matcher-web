import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveTheme } from '@/features/profile/storage'

/** Runs the script afresh, as a page load does before the stylesheet and the app. */
async function runScript() {
  vi.resetModules()
  await import('./applyStoredTheme')
}

describe('applyStoredTheme', () => {
  afterEach(() => document.documentElement.removeAttribute('data-theme'))

  it('applies the theme the account stored', async () => {
    saveTheme('dark')
    await runScript()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    saveTheme('light')
    await runScript()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('leaves the colours to the system for "system", nothing stored or something else', async () => {
    await runScript()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    saveTheme('system')
    await runScript()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    localStorage.setItem('jobmatcher.theme', JSON.stringify({ version: 2, theme: 'dark' }))
    await runScript()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    localStorage.setItem('jobmatcher.theme', '{ broken')
    await runScript()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
  })

  it('survives storage that throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    await runScript()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
  })
})
