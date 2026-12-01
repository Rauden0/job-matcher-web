import { expect, test } from '@playwright/test'
import { providers } from '../src/test/fixtures'
import { mockApi } from './mockApi'

let problems: string[] = []

test.beforeEach(({ page }) => {
  problems = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`))
})

test.afterEach(() => {
  expect(problems, 'console errors, warnings or uncaught exceptions').toEqual([])
})

const PDF = { name: 'Nurse CV.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nRegistered nurse, Brno') }

test('a CV file picked from disk is sent as multipart and read', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/')
  await page.getByLabel('vyberte soubor').setInputFiles(PDF)
  await expect(page.getByText('Nurse CV.pdf')).toBeVisible()
  await expect(page.getByText(/^PDF · \d+ B$/)).toBeVisible()
  await page.getByRole('button', { name: 'Přečíst CV' }).click()

  await expect(page.getByText('nurse.pdf')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Odebrat patient care' })).toBeVisible()
  expect(api.cvFiles).toHaveLength(1)
  expect(api.cvFiles[0]).toContain('name="file"; filename="Nurse CV.pdf"')
  expect(api.cvFiles[0]).toContain('Registered nurse, Brno')
})

test('a CV file can be dropped on the card', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/')
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['# Jana\nCare assistant'], 'cv.md', { type: 'text/markdown' }))
    return transfer
  })
  const zone = page.getByText('Přetáhněte CV sem nebo').locator('..')
  await zone.dispatchEvent('dragover', { dataTransfer })
  await zone.dispatchEvent('drop', { dataTransfer })
  await expect(page.getByText('Markdown · 21 B')).toBeVisible()
  await page.getByRole('button', { name: 'Přečíst CV' }).click()
  await expect(page.getByText('nurse.pdf')).toBeVisible()
  expect(api.cvFiles[0]).toContain('filename="cv.md"')
})

test('sign in with Google, use the account CV, sign out', async ({ page }) => {
  const api = await mockApi(page, { providers })
  await page.goto('/matches')
  const account = page.getByRole('region', { name: 'Účet' })
  await expect(account.getByRole('link', { name: 'Pokračovat přes GitHub' })).toBeVisible()
  await account.getByRole('link', { name: 'Pokračovat přes Google' }).click()

  await expect(page).toHaveURL(/\/matches$/)
  expect(api.logins).toEqual([{ provider: 'google', next: '/matches' }])
  await expect(account.getByText('Jana Nováková')).toBeVisible()
  await expect(account.getByRole('link', { name: /Pokračovat přes/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'Profil', exact: true }).click()
  await expect(page.getByText('Uložené CV')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Odebrat forklift' })).toBeVisible()

  await account.getByRole('button', { name: 'Odhlásit se' }).click()
  await expect(account.getByRole('link', { name: 'Pokračovat přes Google' })).toBeVisible()
  await expect(page.getByText('Uložené CV')).toHaveCount(0)
})

test('a failed sign-in says so on the page it returns to', async ({ page }) => {
  await mockApi(page, { providers })
  await page.goto('/?login_error=access_denied')
  await expect(page.getByRole('alert')).toContainText('Přihlášení bylo zrušeno.')
  await page.getByRole('button', { name: 'Zavřít' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
