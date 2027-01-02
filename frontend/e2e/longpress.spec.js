// Desktop: a right click opens the album menu in place of the browser's (#348).
import { test, expect, openLibrary } from './fixtures'

test('right click on a grid tile opens the album menu; Escape closes it (#348)', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  const tile = page.locator('[data-testid^="library-tile-"]').first()
  await tile.locator('[data-tile-cover]').click({ button: 'right' })
  const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Set rotation' }) })
  await expect(menu).toBeVisible()
  await expect(page.getByTestId('album-page')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  // A plain click still opens the album.
  await tile.locator('[data-tile-cover]').click()
  await expect(page.getByTestId('album-page')).toBeVisible()
})

test('Go to label from the right-click menu opens the label page (#348)', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  await page.locator('[data-testid^="library-tile-"]').first().locator('[data-tile-cover]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Go to label' }).click()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
})
