import { expect, test } from '@playwright/test'
import { mockApi } from './mockApi'

/**
 * Cloudflare's real Turnstile widget, with its always-pass test site key from the (mocked) API,
 * under the CSP the image serves: the unit tests stub the widget, and the other specs run without
 * a site key. It needs the network and the image's CSP, so only CI's image-check job runs it
 * (E2E_TURNSTILE=1).
 */
test.skip(!process.env.E2E_TURNSTILE, "needs the network and the image's CSP")

/** Cloudflare's test site key that always passes, and what it hands out instead of a real token. */
const TEST_SITE_KEY = '1x00000000000000000000AA'
const TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

const CV_TEXT =
  'Registered nurse with 4 years on a surgical ward in Brno. First aid instructor, patient care, IV cannulation.'

test('a pasted CV passes the captcha, which loads only once a CV is on its way', async ({ page }) => {
  const refused: string[] = []
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(message.text())
  })
  const cloudflare: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === 'challenges.cloudflare.com') cloudflare.push(request.url())
  })
  const api = await mockApi(page, { captchaSiteKey: TEST_SITE_KEY })
  const siteKey = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/captcha')

  await page.goto('/')
  await siteKey
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(cloudflare, 'nothing from Cloudflare before a CV is on its way').toEqual([])

  await page.getByText('Nemáte soubor? Vložit text').click()
  await page.getByLabel('Text CV').fill(CV_TEXT)
  const read = page.getByRole('button', { name: 'Přečíst vložený text' })
  await expect(read).toBeEnabled({ timeout: 30_000 })
  await read.click()
  await expect(page.getByText('Vložené CV')).toBeVisible()
  expect(api.captchaTokens).toEqual([TEST_TOKEN])
  expect(cloudflare.length).toBeGreaterThan(0)
  expect(refused, 'resources the CSP refused').toEqual([])
})
