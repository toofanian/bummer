// Artists and Labels tabs: the album-count sort and the +N tile (#296, #298).
import { test, expect, openLibrary, editDemoState } from './fixtures'

const artistRows = page => page.locator('[data-testid^="artist-row-"]')
const labelRows = page => page.locator('[data-testid^="label-row-"]')

// The album count a row's strip announces: "3 albums", "2 of 5 albums", or
// for labels "4 artists, 8 albums" / "4 artists, 2 of 8 albums".
function shownCount(label) {
  const m = label.match(/(\d+)(?: of \d+)? albums?$/)
  return Number(m[1])
}

async function rowsWithCounts(rows) {
  return rows.evaluateAll(els => els.map(el => ({
    name: el.dataset.testid.replace(/^(artist|label)-row-/, ''),
    label: el.querySelector('[data-testid="group-albums"]').getAttribute('aria-label'),
  })))
}

function expectMostAlbumsFirst(rows) {
  const counts = rows.map(r => shownCount(r.label))
  expect(counts, 'album counts, most first').toEqual([...counts].sort((a, b) => b - a))
  // Ties are A to Z.
  for (let i = 1; i < rows.length; i++) {
    if (counts[i] === counts[i - 1]) {
      expect(rows[i - 1].name.localeCompare(rows[i].name, undefined, { sensitivity: 'base' }), `${rows[i - 1].name} before ${rows[i].name}`).toBeLessThanOrEqual(0)
    }
  }
}

// Give one artist `count` albums in all (copies of one of theirs), so their
// row has more covers than fit.
async function giveArtistAlbums(page, artist, count) {
  await editDemoState(page, state => {
    const own = state.albums.filter(a => a.artists.some(x => x.name === artist))
    const base = own[0]
    for (let i = own.length; i < count; i++) {
      state.albums.push({
        ...base,
        service_id: `e2eextra${String(i).padStart(14, '0')}`,
        name: `${base.name} (Take ${i})`,
        added_at: new Date(Date.UTC(2020, 0, 1 + i)).toISOString(),
      })
    }
  })
}

test.describe('Organize by Albums', () => {
  test('sorts artists by album count, most first, ties A to Z, and is remembered', async ({ page }) => {
    await openLibrary(page)
    await page.getByRole('tab', { name: 'Artists' }).click()
    const albums = page.getByRole('radiogroup', { name: 'Organize by' }).getByRole('radio', { name: 'Albums' })
    await albums.click()
    await expect(albums).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('[data-testid^="library-group-"]')).toHaveCount(1)

    const rows = await rowsWithCounts(artistRows(page))
    expect(rows.length).toBeGreaterThan(10)
    expectMostAlbumsFirst(rows)
    // The seed has artists with 3 albums and with fewer, so the sort shows.
    expect(shownCount(rows[0].label)).toBeGreaterThan(shownCount(rows.at(-1).label))

    await page.reload()
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await page.getByRole('tab', { name: 'Artists' }).click()
    await expect(page.getByRole('radiogroup', { name: 'Organize by' }).getByRole('radio', { name: 'Albums' })).toHaveAttribute('aria-checked', 'true')
    expect((await rowsWithCounts(artistRows(page))).map(r => r.name)).toEqual(rows.map(r => r.name))
  })

  test('sorts labels by album count', async ({ page }) => {
    await openLibrary(page)
    await page.getByRole('tab', { name: 'Labels' }).click()
    await page.getByRole('radiogroup', { name: 'Organize by' }).getByRole('radio', { name: 'Albums' }).click()
    const rows = await rowsWithCounts(labelRows(page))
    expectMostAlbumsFirst(rows)
    expect(rows[0].name).toBe('SUBFRAME (UK)')
  })

  test('counts only the albums that pass the filter', async ({ page }) => {
    await openLibrary(page)
    await page.getByRole('tree', { name: 'Tags' }).getByText('Everything I love', { exact: true }).click()
    await page.getByRole('tab', { name: 'Artists' }).click()
    await page.getByRole('radiogroup', { name: 'Organize by' }).getByRole('radio', { name: 'Albums' }).click()
    const rows = await rowsWithCounts(artistRows(page))
    for (const r of rows) expect(r.label).toMatch(/^\d+ of \d+ albums$/)
    expectMostAlbumsFirst(rows)
    // Sorted by the matching count, not the artist's whole library.
    const totals = rows.map(r => Number(r.label.match(/of (\d+)/)[1]))
    const matching = rows.map(r => shownCount(r.label))
    expect(matching).not.toEqual(totals)
  })

  test('the Albums tab has no Albums option', async ({ page }) => {
    await openLibrary(page)
    await expect(page.getByRole('radiogroup', { name: 'Organize by' }).getByRole('radio', { name: 'Albums' })).toHaveCount(0)
  })
})

test.describe('+N tile', () => {
  test('an artist row ends with +N when its covers run out of room, and the counts add up', async ({ page }) => {
    await openLibrary(page)
    await giveArtistAlbums(page, 'Agnes Thorne', 40)
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await page.getByRole('tab', { name: 'Artists' }).click()

    const row = page.getByTestId('artist-row-Agnes Thorne')
    const strip = row.getByTestId('group-albums')
    await expect(strip).toHaveAttribute('aria-label', '40 albums')
    const more = row.getByTestId('group-albums-more')
    await expect(more).toBeVisible()
    const n = Number((await more.innerText()).replace('+', ''))
    const covers = await strip.locator('img').count()
    expect(n).toBeGreaterThan(1)
    expect(covers + n).toBe(40)

    // Every tile sits on the one line; nothing is cut off or wrapped.
    const boxes = await strip.locator(':scope > *').evaluateAll(els => els.map(el => el.getBoundingClientRect().top))
    expect(new Set(boxes).size).toBe(1)
    const fits = await strip.evaluate(el => el.scrollWidth <= el.clientWidth)
    expect(fits).toBe(true)

    // Rows with room for all their covers get no tile.
    await expect(page.getByTestId('artist-row-Annika Solberg').getByTestId('group-albums-more')).toHaveCount(0)
  })

  test('the tile follows the row width as the window resizes', async ({ page }) => {
    await openLibrary(page)
    await page.setViewportSize({ width: 1600, height: 900 })
    await giveArtistAlbums(page, 'Agnes Thorne', 20)
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await page.getByRole('tab', { name: 'Artists' }).click()
    const row = page.getByTestId('artist-row-Agnes Thorne')

    // Wide: all 20 covers fit.
    await expect(row.getByTestId('group-albums').locator('img')).toHaveCount(20)
    await expect(row.getByTestId('group-albums-more')).toHaveCount(0)

    // Narrow: some fold into +N, and the total still adds up.
    await page.setViewportSize({ width: 900, height: 900 })
    const more = row.getByTestId('group-albums-more')
    await expect(more).toBeVisible()
    const n = Number((await more.innerText()).replace('+', ''))
    expect(await row.getByTestId('group-albums').locator('img').count() + n).toBe(20)

    // Wide again: the tile goes away.
    await page.setViewportSize({ width: 1600, height: 900 })
    await expect(row.getByTestId('group-albums-more')).toHaveCount(0)
  })
})
