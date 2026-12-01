import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { providers, signedIn } from '../src/test/fixtures'
import { mockApi, sseFrame } from './mockApi'

const PROFILE = {
  version: 2,
  profile: { cvId: 'c0ffee00-0000-4000-8000-000000000001', cvName: 'nurse.txt', skills: ['patient care'], cities: ['Brno'] },
}

const ANSWER =
  '**Dvě** nabídky sedí:\n\n1. Sestra https://example.test/jobs/1\n   - Brno, `ARIP`\n2. [Pečovatelka](https://example.test/jobs/2)\n\n' +
  '```\nPozice: sestra\n```\n\nVíc na https://x.test'

const scan = (page: Page) =>
  new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()

// Every scan runs in both colour schemes: dark mode has its own colours to keep in contrast.
for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} mode`, () => {
    // Reduced motion: the app then switches colour without a transition, so a button turning
    // from disabled to enabled is never measured halfway (contrast 3.2 against 4.5).
    test.use({ colorScheme, reducedMotion: 'reduce' })

    test.beforeEach(async ({ page }) => {
      await mockApi(page, {
        providers,
        chat: [
          sseFrame('tool_call', { name: 'search_jobs', input: { query: 'nurse', city: 'Brno' } }),
          sseFrame('tool_result', { name: 'search_jobs', is_error: false, count: 2 }),
          sseFrame('answer', { text: ANSWER, unverified_urls: ['https://x.test'] }),
        ],
      })
      await page.addInitScript((stored) => localStorage.setItem('jobmatcher.profile', stored), JSON.stringify(PROFILE))
    })

    test('profile page has no detectable WCAG A/AA violations', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByText('nurse.txt')).toBeVisible()
      await expect(page.getByRole('region', { name: 'Účet' }).getByRole('link', { name: 'Pokračovat přes Google' })).toBeVisible()
      expect((await scan(page)).violations).toEqual([])
    })

    test('profile page with a picked file, the paste section and a failed sign-in has no detectable WCAG A/AA violations', async ({
      page,
    }) => {
      await page.goto('/?login_error=access_denied')
      await page.getByLabel('vyberte soubor').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') })
      await page.getByText('Nemáte soubor? Vložit text').click()
      await expect(page.getByLabel('Text CV')).toBeVisible()
      await expect(page.getByRole('alert')).toBeVisible()
      expect((await scan(page)).violations).toEqual([])
    })

    test('signed-in account panel, with the delete confirmation, has no detectable WCAG A/AA violations', async ({ page }) => {
      await page.unrouteAll()
      await mockApi(page, { providers, user: signedIn })
      await page.goto('/')
      await page.getByRole('button', { name: 'Smazat účet a data' }).click()
      await expect(page.getByRole('button', { name: 'Smazat natrvalo' })).toBeVisible()
      expect((await scan(page)).violations).toEqual([])
    })

    test('matches page has no detectable WCAG A/AA violations', async ({ page }) => {
      await page.goto('/matches')
      await expect(page.getByRole('complementary', { name: 'Vybraná nabídka' }).getByRole('heading', { level: 2 })).toBeVisible()
      expect((await scan(page)).violations).toEqual([])
    })

    test('assistant page with an answer has no detectable WCAG A/AA violations', async ({ page }) => {
      await page.goto('/assistant')
      await page.getByLabel('Zpráva').fill('Které nabídky sedí?')
      await page.getByLabel('Zpráva').press('Enter')
      await expect(page.getByRole('link', { name: /Pečovatelka/ })).toBeVisible()
      await page.getByText('1 krok').click()
      expect((await scan(page)).violations).toEqual([])
    })

    test.describe('on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

      test('the profile with its sections folded has no detectable WCAG A/AA violations', async ({ page }) => {
        await page.goto('/')
        await expect(page.getByRole('button', { name: 'Kde a jak' })).toHaveAttribute('aria-expanded', 'false')
        expect((await scan(page)).violations).toEqual([])
      })

      test('the account sheet and a job on its own screen have no detectable WCAG A/AA violations', async ({ page }) => {
        await page.goto('/matches/1')
        await expect(page.getByRole('heading', { level: 2, name: 'Nurse, surgical ward' })).toBeVisible()
        expect((await scan(page)).violations).toEqual([])
        await page.getByRole('button', { name: 'Otevřít účet a přihlášení' }).click()
        await expect(page.getByRole('dialog', { name: 'Účet' })).toBeVisible()
        expect((await scan(page)).violations).toEqual([])
      })
    })
  })
}
