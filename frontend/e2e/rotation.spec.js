import { test, expect, openLibrary, albumRows, waitForSaved } from './fixtures'

// Rotation (#312): set by hand from a row or the album page, filter by it.

const rotationGroup = page => page.getByRole('group', { name: 'Rotation' })
// Rotation is a tab of the Library filter (#439).
async function openRotation(page) {
  await openLibrary(page)
  await page.getByRole('tablist', { name: 'Filter by' }).getByRole('tab', { name: 'Rotation' }).click()
}
const chipCount = async (page, name) => Number(
  (await rotationGroup(page).getByRole('button', { name, exact: true }).innerText()).replace(/\D+/g, ''),
)

test('sets a rotation from a row menu and filters by it, and it survives a reload', async ({ page }) => {
  await openRotation(page)
  // The seeded levels load after the list shows.
  await expect.poll(() => chipCount(page, 'Core')).toBeGreaterThan(0)
  const before = await chipCount(page, 'Core')
  const row = albumRows(page).filter({ has: page.getByRole('button', { name: 'Rotation: none' }) }).first()
  const id = await row.getAttribute('data-testid')
  await row.getByRole('button', { name: 'Rotation: none' }).click()
  await page.getByRole('menu', { name: 'Rotation' }).getByRole('menuitemradio', { name: 'Core' }).click()
  await expect(page.getByTestId(id).getByRole('button', { name: 'Rotation: Core' })).toBeVisible()
  await expect.poll(() => chipCount(page, 'Core')).toBe(before + 1)

  await rotationGroup(page).getByRole('button', { name: 'Core', exact: true }).click()
  await expect(albumRows(page)).toHaveCount(before + 1)
  await expect(page.getByTestId(id)).toBeVisible()

  // The demo saves a moment later; reload once it has.
  const serviceId = id.replace('library-row-', '')
  await waitForSaved(page, st => st.rotations?.[serviceId] === 'core')
  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByTestId(id).getByRole('button', { name: 'Rotation: Core' })).toBeVisible()
})

test('sets and clears a rotation on the album page', async ({ page }) => {
  await openRotation(page)
  await expect.poll(() => chipCount(page, 'Core')).toBeGreaterThan(0)
  const row = albumRows(page).filter({ has: page.getByRole('button', { name: 'Rotation: none' }) }).first()
  const id = (await row.getAttribute('data-testid')).replace('library-row-', '')
  await row.locator('div.truncate.font-semibold').click()
  // The rotation mark beside Play opens the picker (#472, #498).
  const mark = page.getByTestId('album-page-header').locator('[data-mark="rotation"]')
  const menu = page.getByRole('menu', { name: 'Rotation' })
  await mark.click()
  await menu.getByRole('menuitemradio', { name: 'Niche' }).click()
  await expect(mark).toHaveAttribute('aria-label', 'Rotation: Niche')
  await page.getByRole('button', { name: /Library/ }).first().click()
  await expect(page.getByTestId(`library-row-${id}`).getByRole('button', { name: 'Rotation: Niche' })).toBeVisible()

  await page.getByTestId(`library-row-${id}`).locator('div.truncate.font-semibold').click()
  await mark.click()
  await menu.getByRole('menuitemradio', { name: 'No rotation' }).click()
  await expect(mark).toHaveAttribute('aria-label', 'No rotation')
})

test('shows the rotation symbol over the top right of grid tiles, and it opens the picker', async ({ page }) => {
  await openRotation(page)
  await expect.poll(() => chipCount(page, 'Core')).toBeGreaterThan(0)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  const tile = page.locator('[data-testid^="library-tile-"]').filter({ has: page.getByRole('button', { name: /^Rotation: / }) }).first()
  const badge = tile.getByRole('button', { name: /^Rotation: / })
  await expect(badge.locator('svg[data-rotation-symbol]')).toBeVisible()
  // Top right of the cover.
  const cover = await tile.locator('div.relative.aspect-square').boundingBox()
  const box = await badge.boundingBox()
  expect(box.x + box.width).toBeGreaterThan(cover.x + cover.width - 12)
  expect(box.y).toBeLessThan(cover.y + 12)
  await badge.click()
  await expect(page.getByRole('menu', { name: 'Rotation' })).toBeVisible()
})
