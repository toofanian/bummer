import { test, expect, openLibrary, albumRows, albumRow } from './fixtures'

async function columnValues(page, header) {
  const headers = await page.locator('table thead th').allInnerTexts()
  const idx = headers.findIndex(h => h.replace(/[↑↓]/g, '').trim() === header)
  return albumRows(page).locator(`td:nth-child(${idx + 1})`).allInnerTexts()
}

test('lists the whole seeded library, newest first', async ({ page }) => {
  await openLibrary(page)
  const tab = page.getByRole('tab', { name: /^Albums \([1-9]\d*\)$/ })
  const count = Number((await tab.innerText()).match(/\d+/)[0])
  expect(count).toBeGreaterThan(100)
  await expect(page.getByRole('columnheader', { name: 'Date Added ↓' })).toBeVisible()
  await expect(albumRows(page).first()).toContainText('Brass Republic')
})

test('search filters albums by title and artist', async ({ page }) => {
  await openLibrary(page)
  const search = page.getByRole('textbox', { name: 'Search…' })
  await search.fill('brass republic')
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Kwame Asante Big Band')

  await search.fill('Kwame Asante')
  await expect(albumRows(page).first()).toContainText('Kwame Asante')

  await search.fill('zzzz-no-such-album')
  await expect(albumRows(page)).toHaveCount(0)

  await search.fill('')
  expect(await albumRows(page).count()).toBeGreaterThan(20)
})

test('sorting by a column toggles direction and survives a reload', async ({ page }) => {
  await openLibrary(page)
  // A new column sorts ascending first, a second click flips it.
  await page.getByRole('columnheader', { name: 'Year' }).click()
  await expect(page.getByRole('columnheader', { name: 'Year ↑' })).toBeVisible()
  let years = (await columnValues(page, 'Year')).slice(0, 15).map(Number)
  expect(years).toEqual([...years].sort((a, b) => a - b))

  await page.getByRole('columnheader', { name: 'Year ↑' }).click()
  await expect(page.getByRole('columnheader', { name: 'Year ↓' })).toBeVisible()
  years = (await columnValues(page, 'Year')).slice(0, 15).map(Number)
  expect(years).toEqual([...years].sort((a, b) => b - a))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: 'Year ↓' })).toBeVisible()
  const after = (await columnValues(page, 'Year')).slice(0, 15).map(Number)
  expect(after).toEqual(years)
})

test('sorts by artist alphabetically', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('columnheader', { name: 'Artist' }).click()
  const header = page.getByRole('columnheader', { name: /^Artist [↑↓]$/ })
  await expect(header).toBeVisible()
  const dir = (await header.innerText()).includes('↑') ? 1 : -1
  const artists = (await columnValues(page, 'Artist')).slice(0, 20)
  const sorted = [...artists].sort((a, b) => dir * a.localeCompare(b, undefined, { sensitivity: 'base' }))
  expect(artists.map(a => a.toLowerCase()[0])).toEqual(sorted.map(a => a.toLowerCase()[0]))
})

test('expanding an album shows its tracks', async ({ page }) => {
  await openLibrary(page)
  const row = albumRow(page, 'Brass Republic')
  await row.getByRole('button', { name: 'Expand' }).click()
  await expect(page.getByRole('button', { name: 'Collapse' })).toBeVisible()
  // The track rows render right below the album row.
  const tracks = page.locator('tr.track-row')
  await expect(tracks.first()).toContainText(/\d:\d\d/)
  expect(await tracks.count()).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Collapse' }).click()
  await expect(tracks).toHaveCount(0)
})

test('clicking an artist opens the Artists view on that artist', async ({ page }) => {
  await openLibrary(page)
  await albumRow(page, 'Brass Republic').getByRole('button', { name: 'Kwame Asante Big Band' }).click()
  await expect(page.getByRole('tab', { name: /^Artists/, selected: true })).toBeVisible()
  await expect(page.getByText('Kwame Asante Big Band').first()).toBeVisible()
  await expect(page.getByTestId('artist-meta')).toHaveText(/^\d+ albums?$/)
  await expect(page.getByRole('button', { name: 'Play a random album' })).toHaveCount(0)
})

test('Artists and Labels tabs list the library', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('tab', { name: /^Artists \(\d+\)$/ }).click()
  await expect(page.getByRole('tab', { name: /^Artists/, selected: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Sort artists' })).toBeVisible()
  await expect(page.getByText('Agnes Thorne', { exact: true }).first()).toBeVisible()

  await page.getByRole('tab', { name: /^Labels \(\d+\)$/ }).click()
  await expect(page.getByRole('tab', { name: /^Labels/, selected: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Sort labels' })).toBeVisible()
  await expect(page.getByTestId('label-row-SUBFRAME (UK)')).toBeVisible()
})
