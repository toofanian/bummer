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
  await page.getByRole('menuitem', { name: 'Copy link' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(await readClipboard(page)).toBe(`https://open.spotify.com/album/${id}`)
})

test('the album page copies its link from the top bar (#393)', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  const tile = page.locator('[data-testid^="library-tile-"]').first()
  const id = (await tile.getAttribute('data-testid')).replace('library-tile-', '')
  await tile.locator('[data-tile-cover]').click()
  await expect(page.getByTestId('album-page')).toBeVisible()
  await page.getByTestId('page-bar').getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible()
  expect(await readClipboard(page)).toBe(`https://open.spotify.com/album/${id}`)
})
