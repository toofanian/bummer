import { test, expect, openLibrary, albumRows, albumRow } from './fixtures'

const groupBars = page => page.locator('[data-testid^="library-group-"]')
const years = async page => (await albumRows(page).getByTestId('album-year').allInnerTexts()).map(Number)

test('lists the whole seeded library A to Z by title, with no groups', async ({ page }) => {
  await openLibrary(page)
  await expect(page.getByRole('list', { name: 'Active filters' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true')
  // One slim bar with the column names, no group titles.
  await expect(groupBars(page)).toHaveCount(1)
  await expect(groupBars(page).first()).toContainText('Added')
  const titles = await albumRows(page).locator('div.min-w-0 > div.truncate.font-semibold').allInnerTexts()
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
  expect(titles.slice(0, 12)).toEqual([...titles.slice(0, 12)].sort(collator.compare))
})

test('search filters albums by title only, not artist (#486)', async ({ page }) => {
  await openLibrary(page)
  const search = page.getByRole('textbox', { name: 'Search…' })
  await search.fill('brass republic')
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Kwame Asante Big Band')

  await search.fill('Standards Vol')
  await expect(albumRows(page)).toHaveCount(2)

  await search.fill('Kwame Asante')
  await expect(albumRows(page)).toHaveCount(0)

  await search.fill('zzzz-no-such-album')
  await expect(albumRows(page)).toHaveCount(0)

  await search.fill('')
  expect(await albumRows(page).count()).toBeGreaterThan(20)
})

test('Organize by Year sorts newest first, with no groups, and survives a reload', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Year' }).click()
  await expect(page.getByRole('radio', { name: 'Year' })).toHaveAttribute('aria-checked', 'true')
  await expect(groupBars(page)).toHaveCount(1)
  let ys = (await years(page)).slice(0, 15)
  expect(ys).toEqual([...ys].sort((a, b) => b - a))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Year' })).toHaveAttribute('aria-checked', 'true')
  const after = (await years(page)).slice(0, 15)
  expect(after).toEqual(ys)
})

test('Organize by Artist sorts A to Z by artist, with no groups', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Artist' }).click()
  await expect(page.getByRole('radio', { name: 'Artist' })).toHaveAttribute('aria-checked', 'true')
  await expect(groupBars(page)).toHaveCount(1)
  await expect(page.getByRole('radio', { name: 'Title' })).toHaveCount(0)
})

test('the tag tree filters the list', async ({ page }) => {
  await openLibrary(page)
  const tree = page.getByRole('tree', { name: 'Tags' })
  await tree.getByText('Just one', { exact: true }).click()
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Cumbia del Sol')

  // A folder shows the albums in any tag inside it.
  await tree.getByRole('button', { name: 'Expand Moods' }).click()
  await tree.getByText('Moods', { exact: true }).click()
  expect(await albumRows(page).count()).toBeGreaterThan(1)

  await page.getByRole('button', { name: 'Clear filters' }).click()
  expect(await albumRows(page).count()).toBeGreaterThan(20)
})

test('grid view shows covers', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('radio', { name: 'Grid view' }).click()
  await expect(page.locator('[data-testid^="library-tile-"]').first()).toBeVisible()
  await expect(albumRows(page)).toHaveCount(0)
})

test('the label link opens the label page', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await albumRow(page, 'Brass Republic').getByRole('button', { name: 'Blue Lantern' }).click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
  await expect(page.getByTestId('label-meta')).toBeVisible()
  // Back returns to the Albums list it was opened from (#336).
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(albumRow(page, 'Brass Republic')).toBeVisible()
})

test('clicking an artist opens the Artists view on that artist', async ({ page }) => {
  await openLibrary(page)
  await albumRow(page, 'Brass Republic').getByRole('button', { name: 'Kwame Asante Big Band' }).click()
  await expect(page.getByRole('heading', { name: 'Kwame Asante Big Band', level: 2 })).toBeVisible()
  await expect(page.getByTestId('artist-meta')).toHaveText(/^\d+ albums?$/)
  await expect(page.getByRole('button', { name: 'Play a random album' })).toHaveCount(0)
})

test('Artists and Labels tabs list the library', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('tab', { name: 'Artists' }).click()
  await expect(page.getByRole('tab', { name: 'Artists', selected: true })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('radio', { name: 'Name' })).toHaveCount(0)
  await expect(page.getByTestId('library-group-all')).toContainText('artists')
  await expect(page.getByTestId('artist-row-Agnes Thorne')).toBeVisible()

  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByRole('tab', { name: 'Labels', selected: true })).toBeVisible()
  await expect(page.getByTestId('label-row-SUBFRAME (UK)')).toBeVisible()

  await page.getByRole('radio', { name: 'Plays' }).click()
  await expect(page.getByRole('radio', { name: 'Plays' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('[data-testid^="library-group-"]')).toHaveCount(1)
})

test('a tag filter carries over to artists, with matching / total counts', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('tree', { name: 'Tags' }).getByText('Everything I love', { exact: true }).click()
  await page.getByRole('tab', { name: 'Artists' }).click()
  await expect(page.locator('[data-testid^="artist-row-"]').first().getByTestId('group-albums')).toHaveAttribute('aria-label', /^\d+ of \d+ albums$/)
  await page.locator('[data-testid^="artist-row-"]').first().click()
  await expect(page.getByTestId('artist-meta')).toBeVisible()
})

test('right click on a list row opens the album menu, with keyboard focus in it (#348)', async ({ page }) => {
  await openLibrary(page)
  const row = albumRows(page).first()
  const name = await row.locator('div.min-w-0 > div.truncate.font-semibold').innerText()
  await row.click({ button: 'right' })
  const menu = page.getByRole('menu', { name })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(menu.getByRole('menuitem', { name: 'Remove from library' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(menu.getByRole('menuitem', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(row).toBeFocused()
})

test('right click on an album row of an artist page opens the album menu (#348)', async ({ page }) => {
  await openLibrary(page)
  await albumRow(page, 'Brass Republic').getByRole('button', { name: 'Kwame Asante Big Band' }).click()
  await expect(page.getByTestId('artist-meta')).toBeVisible()
  const row = page.getByTestId('group-page').locator('tr.album-row').first()
  await row.click({ button: 'right' })
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Play' })).toBeFocused()
})
