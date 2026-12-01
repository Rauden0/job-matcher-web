import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { loadTheme, saveTheme, THEME_KEY } from '@/features/profile/storage'
import { renderApp } from '@/test/render'

describe('ThemeSwitch', () => {
  afterEach(() => document.documentElement.removeAttribute('data-theme'))

  it('follows the system until a theme is picked, then stores and applies the pick', async () => {
    const { user } = renderApp('/')
    const group = screen.getByRole('group', { name: 'Vzhled' })
    expect(within(group).getByRole('radio', { name: 'Systém' })).toBeChecked()
    expect(document.documentElement).not.toHaveAttribute('data-theme')

    await user.click(within(group).getByRole('radio', { name: 'Tmavý' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(loadTheme()).toBe('dark')
    await user.click(within(group).getByRole('radio', { name: 'Světlý' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    await user.click(within(group).getByRole('radio', { name: 'Systém' }))
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    expect(loadTheme()).toBe('system')
  })

  it('shows the stored theme as picked', () => {
    saveTheme('light')
    renderApp('/')
    expect(screen.getByRole('radio', { name: 'Světlý' })).toBeChecked()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('is in the phone sheet too, without sign-in, in step with the sidebar', async () => {
    const { user } = renderApp('/')
    await user.click(screen.getByRole('button', { name: 'Otevřít účet a přihlášení' }))
    const sheet = screen.getByRole('dialog', { name: 'Účet' })
    await user.click(within(sheet).getByRole('radio', { name: 'Tmavý' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    const picked = screen.getAllByRole('radio', { name: 'Tmavý', hidden: true })
    expect(picked).toHaveLength(2)
    for (const radio of picked) expect(radio).toBeChecked()
  })

  it('applies a theme picked in another tab', () => {
    renderApp('/')
    saveTheme('dark')
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY })))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(screen.getByRole('radio', { name: 'Tmavý' })).toBeChecked()
  })
})
