import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render'
import { EMPTY_PROFILE } from './profile'
import { loadProfile, STORAGE_KEY, STORAGE_VERSION } from './storage'

/** Another tab saves `text`, and this tab hears of it. */
function savedInAnotherTab(text: string) {
  localStorage.setItem(STORAGE_KEY, text)
  window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: text }))
}

describe('ProfileProvider', () => {
  it('takes a profile another tab saved without writing it back, newer fields included', async () => {
    renderApp('/', { profile: { skills: ['cooking'] } })
    await screen.findByRole('heading', { level: 1 })
    const newer = JSON.stringify({
      version: STORAGE_VERSION,
      profile: { ...EMPTY_PROFILE, skills: ['welding'], addedLater: 'kept' },
    })
    localStorage.setItem(STORAGE_KEY, newer)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    try {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: newer }))
      expect(await screen.findByRole('button', { name: 'Odebrat welding' })).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(setItem).not.toHaveBeenCalled()
      expect(localStorage.getItem(STORAGE_KEY)).toBe(newer)
    } finally {
      setItem.mockRestore()
    }
  })

  it('forgets the profile when another tab clears the storage, and does not write it back', async () => {
    renderApp('/', { profile: { skills: ['cooking'] } })
    expect(await screen.findByRole('button', { name: 'Odebrat cooking' })).toBeInTheDocument()
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odebrat cooking' })).not.toBeInTheDocument())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('saves its own edit after one heard from another tab, keeping the newer fields', async () => {
    const { user } = renderApp('/', { profile: { skills: ['cooking'] } })
    await screen.findByRole('heading', { level: 1 })
    savedInAnotherTab(
      JSON.stringify({ version: STORAGE_VERSION, profile: { ...EMPTY_PROFILE, skills: ['welding'], addedLater: 'kept' } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Odebrat welding' }))
    await waitFor(() => expect(loadProfile().skills).toEqual([]))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toMatchObject({ profile: { addedLater: 'kept' } })
  })
})
