import { test, expect, openLibrary, albumRows } from './fixtures'

async function openLabels(page) {
  await openLibrary(page)
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByTestId('label-row-SUBFRAME (UK)')).toBeVisible()
}

const labelNames = page => page.locator('[data-testid^="label-row-"]').evaluateAll(rows => rows.map(r => r.dataset.testid.replace('label-row-', '')))

test('labels are listed A to Z, and Organize by is remembered', async ({ page }) => {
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
  await expect(page.getByRole('tab', { name: 'In your library · 14' })).toBeVisible()
  expect(await albumRows(page).count()).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Play a random album' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Make a collection' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByTestId('label-row-Blue Lantern')).toBeVisible()
})


test('labels show their logo where one was found, covers otherwise', async ({ page }) => {
  await openLabels(page)
  await expect(page.getByTestId('label-row-Copperleaf').getByTestId('label-logo')).toBeVisible()
  await expect(page.getByTestId('label-row-Blue Lantern').getByTestId('label-logo')).toHaveCount(0)
  await page.getByTestId('label-row-Copperleaf').click()
  await expect(page.getByRole('heading', { name: 'Copperleaf', level: 2 })).toBeVisible()
  await expect(page.getByTestId('label-logo')).toBeVisible()
  await expect(page.getByTestId('label-logo').locator('img')).toHaveJSProperty('complete', true)

  // A label with no logo gets a mosaic of its covers on its page.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
  await expect(page.getByTestId('label-logo')).toHaveCount(0)
})

test('every label gets one logo lookup, and logos are not looked up again on return', async ({ page }) => {
  const lookups = []
  // Count the logo lookups the app makes. The demo backend answers in the
  // page by replacing window.fetch, so wrap whatever fetch it installs.
  await page.addInitScript(() => {
    window.__logoLookups = []
    let current = window.fetch
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => current,
      set(fn) {
        current = function (input, init) {
          if (String(input).endsWith('/library/label-logos')) window.__logoLookups.push(JSON.parse(init.body).labels.map(l => l.name))
          return fn.apply(this, arguments)
        }
      },
    })
  })
  await openLabels(page)
  await expect(page.getByTestId('label-row-Copperleaf').getByTestId('label-logo')).toBeVisible()
  lookups.push(...await page.evaluate(() => window.__logoLookups))
  expect(lookups.length).toBeGreaterThan(0)
  const names = lookups.flat()
  expect(new Set(names).size, 'no label asked twice').toBe(names.length)
  expect(names).toContain('Copperleaf')

  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.getByTestId('label-row-Copperleaf').getByTestId('label-logo')).toBeVisible()
  expect(await page.evaluate(() => window.__logoLookups.length)).toBe(lookups.length)
})

test('album, artist and label pages link to each other (#279)', async ({ page }) => {
  await openLabels(page)
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()

  // Label page → one of its artists.
  const artistLink = page.getByTestId('group-related').getByRole('button').first()
  const artist = await artistLink.innerText()
  await artistLink.click()
  await expect(page.getByRole('heading', { name: artist, level: 2 })).toBeVisible()

  // Artist page → its label.
  await page.getByTestId('group-related').getByRole('button', { name: 'Blue Lantern' }).click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()

  // Album page → its label.
  await albumRows(page).first().click()
  const albumPage = page.getByTestId('album-page')
  await expect(albumPage).toBeVisible()
  await albumPage.getByRole('button', { name: 'Blue Lantern' }).click()
  await expect(albumPage).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
})
