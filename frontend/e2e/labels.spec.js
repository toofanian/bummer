import { test, expect, openLibrary, albumRows, playbackBar, waitForSaved } from './fixtures'

async function openLabels(page) {
  await openLibrary(page)
  await page.getByRole('tab', { name: /^Labels \(\d+\)$/ }).click()
  await expect(page.getByTestId('label-row-SUBFRAME (UK)')).toBeVisible()
}

async function labelNames(page) {
  return page.getByTestId('label-name').allInnerTexts()
}

test('labels are listed with the biggest first, and the sort is remembered', async ({ page }) => {
  await openLabels(page)
  const names = await labelNames(page)
  expect(names[0]).toBe('SUBFRAME (UK)')

  const sort = page.getByRole('group', { name: 'Sort labels' })
  await expect(sort.getByRole('button', { name: 'Albums' })).toHaveAttribute('aria-pressed', 'true')
  await sort.getByRole('button', { name: 'A–Z' }).click()
  await expect(sort.getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true')
  const az = (await labelNames(page)).filter(n => !n.startsWith('('))
  expect(az.slice(0, 5)).toEqual([...az.slice(0, 5)].sort((a, b) => a.localeCompare(b)))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('tab', { name: /^Labels/ }).click()
  await expect(page.getByRole('group', { name: 'Sort labels' }).getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true')
})

test('single-album labels are grouped, or listed one by one', async ({ page }) => {
  await openLabels(page)
  const grouped = await labelNames(page)
  expect(grouped).toContain('Singletons')
  // The label's enlarged tap area sits over the box, so click the label as a finger would.
  const toggle = page.getByRole('checkbox', { name: 'Show single-album labels' })
  await page.locator('label', { has: toggle }).click()
  await expect(toggle).not.toBeChecked()
  await expect.poll(async () => (await labelNames(page)).length).toBeGreaterThan(grouped.length)
  expect(await labelNames(page)).not.toContain('Singletons')
})

test('a label page lists its albums and plays a random one', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
  await expect(page.getByTestId('label-stats')).toContainText('14 albums')
  expect(await albumRows(page).count()).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Play a random album' }).click()
  await expect(playbackBar(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(playbackBar(page)).not.toContainText('Atlas (Interlude)')

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByTestId('label-row-Blue Lantern')).toBeVisible()
})

test('"Make a collection" turns a label into a collection', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Blue Lantern').click()
  await page.getByRole('button', { name: 'Make a collection' }).click()
  await expect(page.getByText(/Created “Blue Lantern”/)).toBeVisible()
  await page.getByRole('button', { name: 'Open collection' }).click()
  await expect(page.getByPlaceholder('Collection name')).toHaveValue('Blue Lantern')
  await expect(page.getByText('14 albums')).toBeVisible()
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
  await page.getByRole('tab', { name: /^Labels/ }).click()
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
  await page.getByRole('button', { name: '← Back' }).click().catch(() => {})
  await expect(page.getByTestId('label-row-Driftwood Records')).toHaveCount(0)
  await expect(page.getByTestId('label-row-Blue Lantern')).toContainText('26 albums')
})
