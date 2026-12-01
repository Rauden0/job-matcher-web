import { defineConfig, devices } from '@playwright/test'

/** Not 4173/5173: other projects on the machine use the Vite defaults. */
const PORT = 4317
const CI = Boolean(process.env.CI)
/** A running server to test instead, such as the built image (nginx, its CSP and headers). */
const BASE_URL = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL ?? `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: BASE_URL
    ? undefined
    : {
        // The production bundle, served by vite preview. Every /api call is mocked in the
        // browser; the proxy target points nowhere so a missed route fails instead of reaching
        // a real API.
        command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
        url: `http://127.0.0.1:${PORT}`,
        env: { JOBMATCHER_API: 'http://127.0.0.1:9' },
        reuseExistingServer: false,
        timeout: 120_000,
      },
})
