import { test, expect, openApp } from './fixtures'

test('opens straight into the demo account with no login', async ({ page }) => {
  await openApp(page)
  await expect(page.getByText('DEMO DATA')).toBeVisible()
  for (const name of ['Home', 'Library']) {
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

test('top navigation switches views', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Albums' })).toBeVisible()
  await page.getByRole('button', { name: 'Library digest' }).click()
  await expect(page.getByText('Library Changes', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByText('Recently Added', { exact: true })).toBeVisible()
})

test('?demo=off switches to the real login, ?demo=on back', async ({ page }) => {
  await page.goto('/?demo=off')
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await expect(page.locator('[data-demo-badge]')).toHaveCount(0)

  // The opt-out sticks for the tab until ?demo=on.
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await page.goto('/?demo=on')
  await expect(page.locator('[data-demo-badge]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toBeVisible()
})
