import { test, expect, openApp, openDemoSettings } from './fixtures'

test('opens straight into the demo account with no login', async ({ page }) => {
  await openApp(page)
  // No top bar (#281): no Bummer name, no floating demo badge.
  await expect(page.getByRole('heading', { name: 'Bummer' })).toHaveCount(0)
  await expect(page.locator('[data-demo-badge]')).toHaveCount(0)
  for (const name of ['Home', 'Library', 'Digest', 'Settings']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('button', { name: 'Tags', exact: true })).toHaveCount(0)
  // No sign-in or Spotify connect screen.
  await expect(page.getByText(/sign in with google/i)).toHaveCount(0)
  await expect(page.getByText(/connect spotify/i)).toHaveCount(0)
})

test('home shows the seeded sections', async ({ page }) => {
  await openApp(page)
  for (const section of ['Recently Played', 'Recently Added', 'Related', 'Lost']) {
    await expect(page.getByText(section, { exact: true })).toBeVisible()
  }
})

test('the navigation switches views', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Albums' })).toBeVisible()
  await page.getByRole('button', { name: 'Digest', exact: true }).click()
  await expect(page.getByText('Library Changes', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByText('Recently Added', { exact: true })).toBeVisible()
})

test('?demo=off switches to the real login, ?demo=on back', async ({ page }) => {
  await page.goto('/?demo=off')
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()

  // The opt-out sticks for the tab until ?demo=on.
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await page.goto('/?demo=on')
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toBeVisible()
  await openDemoSettings(page)
})
