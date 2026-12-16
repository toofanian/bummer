import { test, expect, openLibrary, albumRows } from './fixtures'

// Rotation (#312): set by hand from a row or the album page, filter by it.

const rotationGroup = page => page.getByRole('group', { name: 'Rotation' })
const chipCount = async (page, name) => Number(
  (await rotationGroup(page).getByRole('button', { name, exact: true }).innerText()).replace(/\D+/g, ''),
)

test('sets a rotation from a row menu and filters by it, and it survives a reload', async ({ page }) => {
  await openLibrary(page)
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

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByTestId(id).getByRole('button', { name: 'Rotation: Core' })).toBeVisible()
})

test('sets and clears a rotation on the album page', async ({ page }) => {
  await openLibrary(page)
  await expect.poll(() => chipCount(page, 'Core')).toBeGreaterThan(0)
  const row = albumRows(page).filter({ has: page.getByRole('button', { name: 'Rotation: none' }) }).first()
  const id = (await row.getAttribute('data-testid')).replace('library-row-', '')
  await row.locator('div.truncate.font-semibold').click()
  const rotation = page.getByRole('radiogroup', { name: 'Rotation' })
  await rotation.getByRole('radio', { name: 'Situational' }).click()
  await expect(rotation.getByRole('radio', { name: 'Situational' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: /Library/ }).first().click()
  await expect(page.getByTestId(`library-row-${id}`).getByRole('button', { name: 'Rotation: Situational' })).toBeVisible()

  await page.getByTestId(`library-row-${id}`).locator('div.truncate.font-semibold').click()
  await rotation.getByRole('radio', { name: 'Situational' }).click()
  await expect(rotation.getByRole('radio', { name: 'Situational' })).toHaveAttribute('aria-checked', 'false')
})
