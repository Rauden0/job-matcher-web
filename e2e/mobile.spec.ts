import { expect, test } from '@playwright/test'
import { providers } from '../src/test/fixtures'
import { mockApi } from './mockApi'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const PROFILE = { version: 2, profile: { skills: ['patient care'], cities: ['Brno'] } }

test.beforeEach(async ({ page }) => {
  await page.addInitScript((stored) => localStorage.setItem('jobmatcher.profile', stored), JSON.stringify(PROFILE))
})

test('a phone gets a tab bar, a job on its own screen and back to the list', async ({ page }) => {
  await mockApi(page)
  await page.goto('/matches')
  const nav = page.getByRole('navigation', { name: 'Hlavní navigace' })
  const box = await nav.boundingBox()
  expect(box && box.y + box.height).toBeGreaterThan(800)

  // One column: the list only, until a job is picked.
  await expect(page.getByRole('complementary', { name: 'Vybraná nabídka' })).toHaveCount(0)
  await page.getByRole('link', { name: /Care assistant/ }).click()
  await expect(page).toHaveURL(/\/matches\/2$/)
  await expect(page.getByRole('heading', { level: 2, name: 'Care assistant' })).toBeFocused()
  await expect(page.getByRole('region', { name: 'Nalezené nabídky' })).toHaveCount(0)

  await page.goBack()
  await expect(page.getByRole('link', { name: /Care assistant/ })).toBeFocused()
})

test('the profile sections fold: the filled one closed, the empty ones open', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  const where = page.getByRole('button', { name: 'Kde a jak' })
  await expect(where).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('group', { name: 'Způsob práce' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Priority' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByPlaceholder('např. noční směny, call centrum…')).toBeVisible()

  await where.click()
  await expect(where).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('group', { name: 'Způsob práce' }).getByRole('button', { name: 'Na dálku' }).click()
  await page.getByRole('link', { name: 'Shody', exact: true }).click()
  await page.getByRole('link', { name: 'Profil', exact: true }).click()
  // Still open after a look at the matches.
  await expect(where).toHaveAttribute('aria-expanded', 'true')
})

test('the account opens as a sheet from the top bar', async ({ page }) => {
  await mockApi(page, { providers })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Účet' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Otevřít účet a přihlášení' }).click()
  const sheet = page.getByRole('dialog', { name: 'Účet' })
  await expect(sheet.getByRole('link', { name: 'Pokračovat přes GitHub' })).toBeVisible()
  await sheet.getByRole('group', { name: 'Vzhled' }).getByText('Tmavý').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})

test('the account button is there for the theme even when sign-in is off', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Otevřít účet a přihlášení' }).click()
  const sheet = page.getByRole('dialog', { name: 'Účet' })
  await expect(sheet.getByRole('radio', { name: 'Systém' })).toBeChecked()
  await expect(sheet.getByRole('link', { name: /Pokračovat přes/ })).toHaveCount(0)
})
