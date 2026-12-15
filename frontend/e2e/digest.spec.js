import { test, expect, openApp } from './fixtures'

test('the library digest shows changes, history and stats', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Digest', exact: true }).click()
  for (const heading of ['Library Changes', 'Listening History', 'Monthly Stats']) {
    await expect(page.getByText(heading, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('Top Albums')).toBeVisible()
  await expect(page.getByText('Top Artists')).toBeVisible()
  // Seeded removals and additions both show up.
  await expect(page.getByText('Overplayed Summer Hits')).toBeVisible()
  await expect(page.getByText('Kitchen Table Demos').first()).toBeVisible()
})
