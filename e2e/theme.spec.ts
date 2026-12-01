import { expect, test } from '@playwright/test'
import { mockApi } from './mockApi'

const DARK_BG = 'rgb(9, 9, 11)'
const LIGHT_BG = 'rgb(255, 255, 255)'

test.describe('with the system in light mode', () => {
  test.use({ colorScheme: 'light' })

  test('a dark theme picked in the account applies at once, and on the next load before the app runs', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    const theme = page.getByRole('group', { name: 'Vzhled' })
    await expect(theme.getByRole('radio', { name: 'Systém' })).toBeChecked()
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG)

    await theme.getByText('Tmavý').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG)

    // Without the app's code the page is dark all the same: nothing waits for the app to set it.
    await page.route('**/assets/index-*.js', (route) => route.abort())
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG)
  })
})

test.describe('with the system in dark mode', () => {
  test.use({ colorScheme: 'dark' })

  test('the light theme picked in the account wins over it', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG)
    await page.getByRole('group', { name: 'Vzhled' }).getByText('Světlý').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG)
    await page.reload()
    await expect(page.getByRole('group', { name: 'Vzhled' }).getByRole('radio', { name: 'Světlý' })).toBeChecked()
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG)
  })
})
