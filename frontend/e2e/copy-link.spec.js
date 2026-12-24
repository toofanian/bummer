// Copy a link to an album from its menu or its page (#393).
import { test, expect, openLibrary } from './fixtures'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const readClipboard = page => page.evaluate(() => navigator.clipboard.readText())

test('Copy link in the right-click menu copies the album link (#393)', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  const tile = page.locator('[data-testid^="library-tile-"]').first()
  const id = (await tile.getAttribute('data-testid')).replace('library-tile-', '')
  await tile.locator('[data-tile-cover]').click({ button: 'right' })
  const item = page.getByRole('menuitem', { name: 'Copy link' })
  await item.click()
  // The chain fills with amber, then the menu closes; no pop-up.
  await expect(item.getByTestId('link-trace')).toBeAttached()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByText('Link copied')).toHaveCount(0)
  expect(await readClipboard(page)).toBe(`https://open.spotify.com/album/${id}`)
})

test('the album page copies its link from a small button by About (#393)', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  const tile = page.locator('[data-testid^="library-tile-"]').first()
  const id = (await tile.getAttribute('data-testid')).replace('library-tile-', '')
  await tile.locator('[data-tile-cover]').click()
  await expect(page.getByTestId('album-page')).toBeVisible()
  await expect(page.getByTestId('page-bar').getByRole('button', { name: 'Copy link' })).toHaveCount(0)
  const button = page.getByTestId('album-page-details').getByRole('button', { name: 'Copy link' })
  await button.click()
  await expect(button.getByTestId('link-trace')).toBeAttached()
  await expect(page.getByText('Link copied')).toHaveCount(0)
  expect(await readClipboard(page)).toBe(`https://open.spotify.com/album/${id}`)
})
