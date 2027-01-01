// More phone checks for the album long-press menu (#348).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp } from './fixtures'

const tabBar = page => page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
const albumMenu = page => page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Play' }) })

async function gridTile(page, title) {
  await tabBar(page).getByRole('button', { name: 'Library' }).tap()
  await page.getByRole('radio', { name: 'Grid view' }).tap()
  if (title) {
    await page.getByRole('button', { name: 'Search' }).tap()
    await page.getByRole('textbox', { name: 'Search…' }).fill(title)
  }
  const tile = page.locator('[data-testid^="library-tile-"]').filter(title ? { hasText: title } : {}).first()
  await expect(tile).toBeVisible()
  return tile
}

// Touch down on the middle of `locator`; `moves` drags (dx, dy) per step
// while held. Returns a function that lifts the finger.
async function touch(page, locator, { ms = 700, moves = [] } = {}) {
  const box = await locator.boundingBox()
  const cdp = await page.context().newCDPSession(page)
  let x = box.x + box.width / 2
  let y = box.y + Math.min(box.height / 2, 40)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (const [dx, dy] of moves) {
    x += dx
    y += dy
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
  }
  await page.waitForTimeout(ms)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('tapping outside closes the menu and the tile shows again (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page)
  const cover = tile.locator('[data-tile-cover]')
  await touch(page, cover)
  await expect(albumMenu(page)).toBeVisible()
  // The cover grew out of the tile, so the tile's own cover is hidden meanwhile.
  await expect.poll(() => cover.evaluate(el => getComputedStyle(el).visibility)).toBe('hidden')
  await expect(page.getByTestId('album-page')).toHaveCount(0)

  await page.getByTestId('context-menu-backdrop').tap({ position: { x: 20, y: 20 } })
  await expect(albumMenu(page)).toHaveCount(0)
  await expect.poll(() => cover.evaluate(el => getComputedStyle(el).visibility)).toBe('visible')
})

test('a finger that moves before the hold time scrolls instead of opening the menu (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page)
  await touch(page, tile.locator('[data-tile-cover]'), { moves: [[0, -6], [0, -12], [0, -20], [0, -30]] })
  await expect(albumMenu(page)).toHaveCount(0)
  await expect(page.getByTestId('album-page')).toHaveCount(0)
})

test('Go to artist on a split release offers each artist by name (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page, 'Split 7"')
  await touch(page, tile.locator('[data-tile-cover]'))
  const menu = page.getByRole('menu', { name: 'Split 7"' })
  await menu.getByRole('menuitem', { name: 'Go to artist' }).tap()
  // The symbols give way to the names, still one row.
  await expect(menu.getByRole('menuitem', { name: 'Play' })).toHaveCount(0)
  await menu.getByRole('menuitem', { name: 'Oak & Ember' }).tap()
  await expect(page.getByRole('heading', { name: 'Oak & Ember', level: 2 })).toBeVisible()
  await expect(menu).toHaveCount(0)
})

test('Play from the menu plays the album in the mini player (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page, 'Brass Republic')
  await touch(page, tile.locator('[data-tile-cover]'))
  await albumMenu(page).getByRole('menuitem', { name: 'Play' }).tap()
  await expect(albumMenu(page)).toHaveCount(0)
  await expect(page.getByTestId('mini-playback-bar')).toContainText('Kwame Asante Big Band')
})

test('Tags from the menu tags the album from a sheet (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page, 'Brass Republic')
  await touch(page, tile.locator('[data-tile-cover]'))
  await albumMenu(page).getByRole('menuitem', { name: 'Tags' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Tags' }).last()
  await expect(sheet).toBeVisible()
  // The album's own tags show first, checked (#554).
  await expect(sheet.getByRole('checkbox').first()).toBeChecked()
  // Folders start closed (#354): open the first one and tick a tag in it.
  await sheet.locator('button[aria-expanded="false"]').first().tap()
  const name = await sheet.getByRole('checkbox', { checked: false }).first().getAttribute('aria-label')
  const box = sheet.getByRole('checkbox', { name, exact: true }).first()
  await expect(box).not.toBeChecked()
  await box.tap()
  await expect(box).toBeChecked()
})

test('a long press on a track row opens no menu (#348)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page, 'Brass Republic')
  await tile.locator('[data-tile-cover]').tap()
  const album = page.getByTestId('album-page')
  await expect(album).toBeVisible()
  const row = album.getByTestId('album-page-tracks').getByRole('listitem').first()
  await expect(row).toBeVisible()
  await touch(page, row)
  await page.waitForTimeout(300)
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('the tag sheet list scrolls and takes taps with real touch (#410)', async ({ page }) => {
  await openApp(page)
  const tile = await gridTile(page, 'Brass Republic')
  await touch(page, tile.locator('[data-tile-cover]'))
  await albumMenu(page).getByRole('menuitem', { name: 'Tags' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Tags' }).last()
  await expect(sheet).toBeVisible()
  await page.waitForTimeout(600)
  // Folders start closed (#354): open a few so the list is long enough to scroll.
  for (const name of ['No folder', 'Genres', 'Moods']) await sheet.getByRole('button', { name, exact: true }).tap()
  const list = sheet.getByTestId('tag-picker-list')
  const lb = await list.boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const x = lb.x + lb.width / 2
  let y = lb.y + lb.height - 20
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 0; i < 10; i++) {
    y -= 20
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(50)
  // Let the fling settle: a touch during it only stops it.
  await expect.poll(async () => {
    const a = await list.evaluate(el => el.scrollTop)
    await page.waitForTimeout(150)
    return a === await list.evaluate(el => el.scrollTop)
  }).toBe(true)
  // Tap a tag below the top of the scrolled list. How far the fling goes
  // depends on the machine's speed, and the window can land on folder rows
  // only, so bring that tag fully into the list if it isn't yet.
  const inside = (b, l) => b && b.y > l.y + 10 && b.y + b.height < l.y + l.height - 10
  let cb = null
  for (const c of await sheet.getByRole('checkbox').all()) {
    const b = await c.boundingBox()
    if (b && b.y > lb.y + 10) { cb = c; break }
  }
  expect(cb, 'a tag below the top of the scrolled list').not.toBeNull()
  let box = await cb.boundingBox()
  if (!inside(box, lb)) {
    await cb.evaluate(el => el.scrollIntoView({ block: 'center' }))
    box = await cb.boundingBox()
  }
  expect(inside(box, lb), 'the tag is fully inside the list').toBe(true)
  const before = await cb.isChecked()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y: box.y + box.height / 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(cb).toBeChecked({ checked: !before })
  await cdp.detach()
})
