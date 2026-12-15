import { test, expect, openLibrary, albumRows, waitForSaved } from './fixtures'

async function openLabels(page) {
  await openLibrary(page)
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByTestId('label-row-SUBFRAME (UK)')).toBeVisible()
}

const labelNames = page => page.locator('[data-testid^="label-row-"]').evaluateAll(rows => rows.map(r => r.dataset.testid.replace('label-row-', '')))

test('labels are listed A to Z under letter bars, and Organize by is remembered', async ({ page }) => {
  await openLabels(page)
  const names = (await labelNames(page)).slice(0, 8)
  expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: 'base' })))
  await expect(page.locator('[data-testid^="library-group-"]').first()).toContainText(/labels?/)

  await page.getByRole('radio', { name: 'Plays' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByRole('radio', { name: 'Plays' })).toHaveAttribute('aria-checked', 'true')
})

test('a label page shows a slim header and its albums', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
  await expect(page.getByTestId('label-meta')).toHaveText('14 albums')
  expect(await albumRows(page).count()).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Play a random album' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Make a collection' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByTestId('label-row-Blue Lantern')).toBeVisible()
})

test('renaming a label is saved as an alias', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Blue Lantern').click()
  await page.getByRole('button', { name: 'Label options' }).click()
  await page.getByRole('menuitem', { name: 'Rename…' }).click()
  await page.getByRole('textbox', { name: 'New label name' }).fill('Blue Lantern Records')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern Records', level: 2 })).toBeVisible()
  await waitForSaved(page, state => Object.values(state.labelAliases || {}).includes('Blue Lantern Records'))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByTestId('label-row-Blue Lantern Records')).toBeVisible()
  await expect(page.getByTestId('label-row-Blue Lantern')).toHaveCount(0)
})

test('merging one label into another combines their albums', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Driftwood Records').click()
  await page.getByRole('button', { name: 'Label options' }).click()
  await page.getByRole('menuitem', { name: /Merge into/ }).click()
  await page.getByRole('textbox', { name: 'Search labels' }).fill('Blue Lantern')
  await page.getByTestId('merge-picker').getByRole('button', { name: 'Blue Lantern', exact: true }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click().catch(() => {})
  await expect(page.getByTestId('label-row-Driftwood Records')).toHaveCount(0)
  await expect(page.getByTestId('label-row-Blue Lantern').getByTestId('group-albums')).toHaveAttribute('aria-label', '26 albums')
})
