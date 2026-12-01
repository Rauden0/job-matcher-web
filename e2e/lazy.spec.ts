import { expect, test } from '@playwright/test'
import { mockApi } from './mockApi'

// The matches page is one of the pages in a chunk of its own.
const MATCHES_CHUNK = '**/assets/MatchesPage-*.js'

test('a page opened directly shows a loading state until its code is in', async ({ page }) => {
  await mockApi(page)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(MATCHES_CHUNK, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/matches')
  await expect(page.getByRole('status')).toHaveText('Načítám stránku…')
  await expect(page.getByRole('navigation', { name: 'Hlavní navigace' })).toBeVisible()
  release()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shody')
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('a page whose code does not load offers a reload, which brings it', async ({ page }) => {
  await mockApi(page)
  await page.route(MATCHES_CHUNK, (route) => route.abort())
  await page.goto('/')
  await page.getByRole('link', { name: 'Shody', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stránku se nepodařilo načíst.')
  await expect(page.getByRole('navigation', { name: 'Hlavní navigace' })).toBeVisible()

  await page.unroute(MATCHES_CHUNK)
  await page.getByRole('button', { name: 'Načíst znovu' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shody')
})
