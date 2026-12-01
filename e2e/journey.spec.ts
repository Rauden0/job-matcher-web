import { expect, test } from '@playwright/test'
import { mockApi, sseFrame } from './mockApi'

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

const CV_TEXT =
  'Registered nurse with 4 years on a surgical ward in Brno. First aid instructor, patient care, IV cannulation.'

test('profile → matches → job → streamed assistant answer', async ({ page }) => {
  const api = await mockApi(page, {
    chat: [
      ': connected\n\n',
      sseFrame('tool_call', { name: 'get_job', input: { job_id: 2 } }),
      sseFrame('tool_result', { name: 'get_job', is_error: false, count: null }),
      sseFrame('answer', {
        text: 'Yes: you have the patient care it asks for. https://example.test/jobs/2',
        unverified_urls: [],
        cited_jobs: [{ url: 'https://example.test/jobs/2', title: 'Care assistant', company: 'Home Care Ltd' }],
      }),
    ],
  })

  await page.goto('/')
  await expect(page).toHaveTitle('Profil · JobMatcher')
  await page.getByText('Nemáte soubor? Vložit text').click()
  await page.getByLabel('Text CV').fill(CV_TEXT)
  await page.getByRole('button', { name: 'Přečíst vložený text' }).click()
  await expect(page.getByText('Vložené CV')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Odebrat patient care' })).toBeVisible()
  await page.getByRole('group', { name: 'Způsob práce' }).getByRole('button', { name: 'Na dálku' }).click()

  await page.getByRole('link', { name: 'Zobrazit shody' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 nabídky sedí.')
  expect(api.searchQueries[0]?.get('q')).toBe('patient care first aid')
  expect(api.searchQueries[0]?.get('city')).toBe('Brno')
  expect(api.searchQueries[0]?.getAll('remote_policy')).toEqual(['hybrid', 'onsite'])

  const panel = page.getByRole('complementary', { name: 'Vybraná nabídka' })
  await expect(panel.getByRole('heading', { name: 'Nurse, surgical ward' })).toBeVisible()
  await page.getByRole('link', { name: /Care assistant/ }).click()
  await expect(page).toHaveURL(/\/matches\/2$/)
  await expect(panel.getByRole('heading', { name: 'Care assistant' })).toBeVisible()

  await panel.getByRole('link', { name: 'Zeptat se asistenta' }).click()
  await expect(page).toHaveURL(/\/assistant$/)
  const message = page.getByLabel('Zpráva')
  await expect(message).toHaveValue('Pověz mi o nabídce „Care assistant“ ve firmě Home Care Ltd (ID nabídky 2). Hodím se na ni?')
  await message.press('Enter')

  const conversation = page.getByRole('region', { name: 'Konverzace' })
  await expect(conversation.getByText('Yes: you have the patient care it asks for.')).toBeVisible()
  await expect(conversation.getByRole('link', { name: /^Care assistant · Home Care Ltd/ })).toHaveAttribute(
    'href',
    'https://example.test/jobs/2',
  )
  await conversation.getByText('1 krok').click()
  await expect(conversation.getByRole('list', { name: 'Co asistent udělal' })).toContainText('Čtu nabídku #2')
  await expect(page.getByRole('status')).toContainText('Asistent odpověděl')
  expect(api.chatBodies[0]).toEqual({
    message: 'Pověz mi o nabídce „Care assistant“ ve firmě Home Care Ltd (ID nabídky 2). Hodím se na ni?',
    cv_id: '3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11',
    history: [],
    profile: { skills: ['patient care', 'first aid'], must_have: [], deal_breakers: [] },
  })

  await page.reload()
  await page.getByRole('link', { name: 'Profil', exact: true }).click()
  await expect(page.getByText('Vložené CV')).toBeVisible()
})

test('keyboard: skip link, navigation and focus', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Přeskočit na obsah' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()

  await page.getByRole('link', { name: 'Asistent' }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveTitle('Asistent · JobMatcher')
  await expect(page.getByRole('main')).toBeFocused()
})

test('unknown paths show the 404 page', async ({ page }) => {
  await mockApi(page)
  await page.goto('/does/not/exist')
  await expect(page.getByRole('heading', { name: 'Tady nic není.' })).toBeVisible()
  await page.getByRole('link', { name: 'Přejít na profil' }).click()
  await expect(page).toHaveTitle('Profil · JobMatcher')
})

test.describe('an answer that comes while the user reads farther up', () => {
  // Instant scrolling, so the page is where the test put it when the answer comes.
  test.use({ reducedMotion: 'reduce' })

  test('leaves the page where it is and waits behind a button', async ({ page }) => {
    await mockApi(page)
    const long = Array.from({ length: 40 }, (_, index) => `Odstavec ${index + 1} první odpovědi.`).join('\n\n')
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let chats = 0
    await page.route('**/api/chat', async (route) => {
      const first = ++chats === 1
      if (!first) await held
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: sseFrame('answer', { text: first ? long : 'Druhá odpověď.', unverified_urls: [], cited_jobs: [] }),
      })
    })

    await page.goto('/assistant')
    const message = page.getByLabel('Zpráva')
    await message.fill('První otázka')
    await message.press('Enter')
    await expect(page.getByText('Odstavec 40 první odpovědi.')).toBeVisible()
    await message.fill('Druhá otázka')
    await message.press('Enter')
    await expect(page.getByText('Přemýšlím')).toBeVisible()
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      return new Promise((resolve) => requestAnimationFrame(resolve))
    })
    release()

    const button = page.getByRole('button', { name: 'Nová odpověď' })
    await expect(button).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await button.click()
    const exchange = page.getByRole('article', { name: 'Druhá otázka' })
    await expect(exchange).toBeFocused()
    await expect(exchange.getByText('Druhá odpověď.')).toBeInViewport()
    await expect(button).toHaveCount(0)
  })
})
