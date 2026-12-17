import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against preview demo mode (src/demo/): a fake signed-in
// account whose backend, Supabase and Spotify calls are all answered in the
// browser from seeded data. No real login, network or database is involved,
// and every test starts from fresh seed data because each Playwright test gets
// its own browser context (and so its own localStorage).
//
// Run: npm --prefix frontend run test:e2e
// Set PLAYWRIGHT_CHROMIUM_PATH to use an already-installed Chromium instead of
// the one `npx playwright install chromium` downloads.

const PORT = Number(process.env.E2E_PORT || 5173)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } }, testIgnore: /mobile\.spec/ },
    // Desktop Chromium turns a sideways swipe into Back (touchpad history
    // navigation), which phones don't do; it would leave the app mid-test
    // when swiping between tabs (#326).
    { name: 'mobile', use: { ...devices['Pixel 7'], launchOptions: { executablePath, args: ['--overscroll-history-navigation=0', '--disable-features=OverscrollHistoryNavigation'] } }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    env: {
      VITE_DEMO_MODE: 'true',
      // Only used by the ?demo=off test, which shows the real login screen.
      // Nothing is ever sent to this address.
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'e2e-stub-anon-key',
    },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
