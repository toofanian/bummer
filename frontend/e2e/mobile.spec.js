// Phone layout (Pixel 7 viewport, touch). Runs in the "mobile" project.
import { test, expect, openApp, waitForSaved } from './fixtures'

const tabBar = page => page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
const miniBar = page => page.getByTestId('mini-playback-bar')
const card = (page, title) => page.locator('[data-testid^="album-card-"], [data-testid^="library-row-"]').filter({ hasText: title }).first()

async function tab(page, name) {
  await tabBar(page).getByRole('button', { name }).tap()
}

test('the bottom tab bar switches between every view', async ({ page }) => {
  await openApp(page)
  await expect(page.getByRole('tab', { name: 'Played' })).toBeVisible()
  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(tabBar(page).getByRole('button')).toHaveCount(4)
  await tab(page, 'Digest')
  await expect(page.getByText('Library Changes', { exact: true }).or(page.getByRole('tab', { name: 'Changes' })).first()).toBeVisible()
  await tab(page, 'Settings')
  await expect(page.getByTestId('settings-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Demo data' })).toHaveCount(0)
  await tab(page, 'Home')
  await expect(page.getByRole('tab', { name: 'Played' })).toBeVisible()
})

test('home sections switch with the tabs', async ({ page }) => {
  await openApp(page)
  for (const name of ['Added', 'Related', 'Lost', 'Played']) {
    await page.getByRole('tab', { name }).tap()
    await expect(page.getByRole('tab', { name, selected: true })).toBeVisible()
    await expect(page.locator('[data-testid^="album-item-"]:visible').first()).toBeVisible()
  }
})

test('tapping an album card opens its page; Play there updates the mini player', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await card(page, 'Brass Republic').getByText('Brass Republic', { exact: true }).tap()
  await page.getByTestId('album-page').getByRole('button', { name: 'Play', exact: true }).tap()
  await expect(miniBar(page)).toContainText('Kwame Asante Big Band')
  await expect(miniBar(page).getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('the mini player opens the full-screen player, which controls playback', async ({ page }) => {
  await openApp(page)
  await miniBar(page).getByText('Atlas (Interlude)').tap()
  const full = page.getByRole('dialog', { name: 'Now playing' }).or(page.locator('[aria-label="Now playing"]').filter({ has: page.getByRole('button', { name: 'Close now playing' }) }))
  await expect(full.first()).toBeVisible()
  await full.first().getByRole('button', { name: 'Pause' }).tap()
  await expect(full.first().getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await full.first().getByRole('button', { name: 'Next track' }).tap()
  await full.first().getByRole('button', { name: 'Close now playing' }).tap()
  await expect(miniBar(page)).toBeVisible()
  // The words of the song playing (the bar also holds the next and previous
  // songs' words, off to the sides, for the swipe: #492).
  await expect(miniBar(page).getByTestId('mini-text-current')).not.toContainText('Atlas (Interlude)')
})

test('search opens a bar in the Library row and filters the list in place', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Search' }).tap()
  const input = page.getByRole('textbox', { name: 'Search…' })
  await expect(input).toBeFocused()
  await expect(page.getByRole('button', { name: /^Organize by/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Filter: All albums' })).toBeVisible()
  await input.fill('Brass Republic')
  await expect(page.locator('[data-testid^="library-row-"]')).toHaveCount(1)
  await expect(card(page, 'Brass Republic')).toContainText('Kwame Asante Big Band')
  await input.fill('Kwame')
  expect(await page.locator('[data-testid^="library-row-"]').count()).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(input).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Filter:/ })).toBeVisible()
  await expect(card(page, '1999')).toBeVisible()
})

test('tag an album with the bottom-sheet tag picker', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await card(page, 'Bootleg').getByRole('button', { name: 'Add tag' }).tap()
  const picker = page.getByRole('dialog', { name: 'Tags' })
  await expect(picker).toBeVisible()
  // Folders start closed (#354); a search opens the one holding Car.
  await picker.getByPlaceholder('Search tags').fill('Car')
  await picker.getByRole('checkbox', { name: 'Car', exact: true }).tap()
  await expect(card(page, 'Bootleg').getByRole('button', { name: '1 tag' })).toBeVisible()
  await page.getByTestId('sheet-scrim').tap({ position: { x: 20, y: 20 } })
  await expect(picker).toHaveCount(0)
  await waitForSaved(page, state => {
    const car = state.collections.find(c => c.name === 'Car')
    const bootleg = state.albums.find(a => a.name === 'Bootleg')
    return (state.collectionAlbums[car.id] || []).includes(bootleg.service_id)
  })
})

test('the filter button filters the library from a sheet (#439)', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Filter: All albums' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Filter' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('tab', { name: 'Tags', selected: true })).toBeVisible()
  // A folder opens and is picked; the sheet stays up for more picks.
  await sheet.getByText('Moods', { exact: true }).tap()
  await expect(page.getByRole('button', { name: 'Filter: Moods' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Collapse Moods' })).toBeVisible()
  // Just one sits in No folder, which starts open. Picks add up; the button
  // shows the count once there is more than one, the tab shows it too.
  await sheet.getByText('Just one', { exact: true }).tap()
  await expect(page.getByRole('button', { name: 'Filter: 2 filters' })).toBeVisible()
  await expect(sheet.getByRole('tab', { name: 'Tags (2)' })).toBeVisible()
  const pills = sheet.getByRole('list', { name: 'Active filters' })
  await expect(pills.locator('[data-pick-icon="folder"]')).toHaveCount(1)
  await expect(pills.locator('[data-pick-icon="tag"]')).toHaveCount(1)
  await sheet.getByRole('button', { name: 'Remove Moods' }).tap()
  await expect(page.getByRole('button', { name: 'Filter: Just one' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Show 1 album' }).tap()
  await expect(sheet).toHaveCount(0)
  await expect(page.locator('[data-testid^="library-row-"]')).toHaveCount(1)
})

test('the Filter sheet swipes between Tags, Rotation, Genres and Decades, and stacks picks (#439)', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Filter: All albums' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Filter' })
  await expect(sheet.getByRole('tree', { name: 'Tags' })).toBeVisible()
  await page.waitForTimeout(400)
  // A real sideways swipe across the tag list.
  const box = await sheet.getByRole('tree', { name: 'Tags' }).boundingBox()
  const y = box.y + 40
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', box.x + box.width - 30)
  for (let i = 1; i <= 8; i++) await touch('touchMove', box.x + box.width - 30 - i * 35)
  await touch('touchEnd', 0)
  await expect(sheet.getByRole('tab', { name: 'Rotation', selected: true })).toBeVisible()
  await sheet.getByRole('tab', { name: 'Decades' }).tap()
  const decades = sheet.getByRole('group', { name: 'Decades' })
  await decades.getByRole('button').first().tap()
  await sheet.getByRole('tab', { name: 'Tags' }).tap()
  await sheet.getByText('Everything I love', { exact: true }).tap()
  await expect(sheet.getByRole('list', { name: 'Active filters' }).getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Filter: 2 filters' })).toBeVisible()
  await expect(sheet.getByRole('tab', { name: 'Decades (1)' })).toBeVisible()
  // Two decades at once.
  await sheet.getByRole('tab', { name: 'Decades (1)' }).tap()
  await decades.getByRole('button').nth(1).tap()
  await expect(sheet.getByRole('tab', { name: 'Decades (2)' })).toBeVisible()
  await expect(sheet.getByRole('list', { name: 'Active filters' }).getByRole('listitem')).toHaveCount(3)
  await sheet.getByRole('button', { name: 'Clear filters' }).tap()
  await expect(page.getByRole('button', { name: 'Filter: All albums' })).toBeVisible()
})

test('a tag made in the Filter sheet is saved and survives a reload (#439)', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Filter: All albums' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Filter' })
  await sheet.getByRole('button', { name: 'Add tag or folder' }).tap()
  await page.getByRole('dialog', { name: 'New' }).getByRole('menuitem', { name: 'New tag' }).tap()
  await sheet.getByPlaceholder('Search tags').fill('Road trip')
  await sheet.getByPlaceholder('Search tags').press('Enter')
  await expect(sheet.getByText('Road trip', { exact: true })).toBeVisible()
  await waitForSaved(page, s => s.collections.some(c => c.name === 'Road trip'))
  await page.reload()
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Filter: All albums' }).tap()
  await expect(page.getByRole('dialog', { name: 'Filter' }).getByText('Road trip', { exact: true })).toBeVisible()
})

test('Organize by sorts the library from a sheet, with no groups', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: /Organize by/ }).tap()
  const sheet = page.getByRole('dialog', { name: 'Organize by' })
  await sheet.getByText('Year', { exact: true }).tap()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Organize by/ })).toContainText('Year')
  await expect(page.locator('[data-testid^="library-group-"]')).toHaveCount(0)
})

test('the Artists and Labels tabs span the width and open their pages', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('tab', { name: 'Labels' }).tap()
  await expect(page.getByRole('tab', { name: 'Labels', selected: true })).toBeVisible()
  await page.getByTestId('label-row-Blue Lantern').tap()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
})

test('the page never scrolls sideways', async ({ page }) => {
  await openApp(page)
  for (const name of ['Home', 'Library', 'Digest']) {
    await tab(page, name)
    await page.waitForTimeout(300)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `${name} overflows horizontally`).toBeLessThanOrEqual(0)
  }
})

// One-finger swipe of 70% of the width through CDP touch events (#326):
// dir -1 = towards the next tab, 1 = the previous one. The tabs page through
// the browser's own scroll-snap, which settles on the nearest page.
async function swipe(page, locator, dir) {
  const box = await locator.boundingBox()
  const width = page.viewportSize().width
  const y = box.y + Math.min(box.height / 2, 200)
  const from = dir < 0 ? width * 0.85 : width * 0.15
  const cdp = await page.context().newCDPSession(page)
  const point = px => [{ x: px, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) })
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(from + (dir * width * 0.7 * i) / 10) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('swiping left/right on the content switches Home and Library tabs (#326)', async ({ page }) => {
  await openApp(page)
  const homeList = page.locator('[data-testid^="album-item-"]:visible').first()
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()
  await swipe(page, homeList, -1)
  await expect(page.getByRole('tab', { name: 'Played', selected: true })).toBeVisible()
  await swipe(page, page.locator('[data-testid^="album-item-"]:visible').first(), 1)
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()
  // Past the first tab nothing happens.
  await swipe(page, page.locator('[data-testid^="album-item-"]:visible').first(), 1)
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()

  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await swipe(page, page.locator('[data-testid^="library-row-"]').first(), -1)
  await expect(page.getByRole('tab', { name: 'Artists', selected: true })).toBeVisible()
})

test('a vertical scroll on Home does not switch tabs (#326)', async ({ page }) => {
  await openApp(page)
  const item = page.locator('[data-testid^="album-item-"]:visible').first()
  const box = await item.boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const x = box.x + box.width / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 500 }] })
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - i * 8, y: 500 - i * 40 }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(500)
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()
})

test('Home opens on Added, with tabs in the order Added, Played, Related, Lost', async ({ page }) => {
  await openApp(page)
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()
  // Accessible names, not innerText: the labels are styled uppercase.
  const names = await page.getByRole('tablist').first().getByRole('tab').evaluateAll(els => els.map(el => el.textContent.trim()))
  expect(names).toEqual(['Added', 'Played', 'Related', 'Lost'])
})

test('Home keeps its sub-tab and scroll position across a trip to the Library', async ({ page }) => {
  await openApp(page)
  await page.getByRole('tab', { name: 'Lost' }).tap()
  const list = page.locator('[data-testid^="album-item-"]:visible').first()
  await expect(list).toBeVisible()
  const pane = await list.evaluateHandle(el => {
    let node = el.parentElement
    while (node && !(node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement
    return node
  })
  await pane.evaluate(el => { el.scrollTop = 300 })
  const scrolled = await pane.evaluate(el => el.scrollTop)
  expect(scrolled).toBeGreaterThan(0)

  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await tab(page, 'Home')
  await expect(page.getByRole('tab', { name: 'Lost', selected: true })).toBeVisible()
  expect(await pane.evaluate(el => el.isConnected && el.scrollTop)).toBe(scrolled)
})

test('the filter icon in the search bar filters while searching', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Search' }).tap()
  const input = page.getByRole('textbox', { name: 'Search…' })
  await input.fill('a')
  const all = await page.locator('[data-testid^="library-row-"]').count()
  expect(all).toBeGreaterThan(1)

  await page.getByRole('button', { name: 'Filter: All albums' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Filter' })
  await sheet.getByText('Just one', { exact: true }).tap()
  await sheet.getByRole('button', { name: /^Show / }).tap()
  await expect(sheet).toHaveCount(0)

  // Still searching, now inside the tag too.
  await expect(input).toHaveValue('a')
  await expect(page.getByRole('button', { name: 'Filter: Just one' })).toBeVisible()
  await expect(page.locator('[data-testid^="library-row-"]')).toHaveCount(1)
  await expect(card(page, 'Cumbia del Sol')).toBeVisible()

  // A search the tag doesn't match shows nothing.
  await input.fill('Brass Republic')
  await expect(page.locator('[data-testid^="library-row-"]')).toHaveCount(0)

  // Cancel clears the search; the filter stays.
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(page.getByRole('button', { name: 'Filter: Just one' })).toBeVisible()
  await expect(page.locator('[data-testid^="library-row-"]')).toHaveCount(1)
})

test('search finds labels on the Labels tab and artists on the Artists tab', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('tab', { name: 'Labels' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  const input = page.getByRole('textbox', { name: 'Search…' })
  await input.fill('copper')
  await expect(page.locator('[data-testid^="label-row-"]')).toHaveCount(1)
  await expect(page.getByTestId('label-row-Copperleaf')).toBeVisible()

  await input.press('Escape')
  await expect(input).toHaveCount(0)
  expect(await page.locator('[data-testid^="label-row-"]').count()).toBeGreaterThan(5)

  await page.getByRole('tab', { name: 'Artists' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Agnes')
  await expect(page.locator('[data-testid^="artist-row-"]')).toHaveCount(1)
  await expect(page.getByTestId('artist-row-Agnes Thorne')).toBeVisible()
})

test('label rows show logos, and artists that don\'t fit fold into a +N tile', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('tab', { name: 'Labels' }).tap()
  const copperleaf = page.getByTestId('label-row-Copperleaf')
  await expect(copperleaf.getByTestId('label-logo')).toBeVisible()
  await expect(page.getByTestId('label-row-Blue Lantern').getByTestId('label-logo')).toHaveCount(0)

  // Copperleaf has 8 artists, more than fit on a phone row.
  const strip = copperleaf.getByTestId('group-albums')
  await expect(strip).toHaveAttribute('aria-label', /^8 artists, /)
  const more = copperleaf.getByTestId('group-albums-more')
  await expect(more).toBeVisible()
  const n = Number((await more.innerText()).replace('+', ''))
  const shown = await strip.locator(':scope > *').count() - 1
  expect(shown + n).toBe(8)
  expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('Organize by Albums sorts labels from the sheet', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('tab', { name: 'Labels' }).tap()
  await page.getByRole('button', { name: /Organize by/ }).tap()
  await page.getByRole('dialog', { name: 'Organize by' }).getByText('Albums', { exact: true }).tap()
  await expect(page.getByRole('button', { name: /Organize by/ })).toContainText('Albums')
  const counts = await page.locator('[data-testid^="label-row-"] [data-testid="group-albums"]').evaluateAll(els => els.map(el => Number(el.getAttribute('aria-label').match(/(\d+) albums?$/)[1])))
  expect(counts.length).toBeGreaterThan(5)
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
})

test('the device picker opens as a bottom sheet and switches device (#314)', async ({ page }) => {
  await openApp(page)
  await page.getByTestId('mini-device-indicator').click()
  const sheet = page.getByRole('dialog', { name: 'Connect to a device' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('option', { name: /Demo iPhone/ }).click()
  await expect(sheet).toHaveCount(0)
})

test('swiping down on the full-screen player closes it (#324)', async ({ page }) => {
  await openApp(page)
  await miniBar(page).getByText('Atlas (Interlude)').tap()
  const full = page.getByRole('dialog', { name: 'Now playing' })
  await expect(full).toBeVisible()
  // Wait for the slide-up to finish so the touch lands on the player.
  await expect.poll(async () => (await full.boundingBox()).y).toBe(0)
  const cdp = await page.context().newCDPSession(page)
  const point = y => [{ x: 200, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(300) })
  for (let y = 320; y <= 600; y += 20) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(y) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByRole('dialog', { name: 'Now playing', includeHidden: true })).toHaveAttribute('aria-hidden', 'true')
  await expect(miniBar(page)).toBeVisible()
})

test('Back from a label opened on an album returns to the album, scrolled as it was (#336)', async ({ page }) => {
  // A short phone, so the album page has room to scroll.
  await page.setViewportSize({ width: 412, height: 600 })
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await card(page, 'Brass Republic').getByText('Brass Republic', { exact: true }).tap()
  const album = page.getByTestId('album-page')
  await expect(album.getByRole('heading', { name: 'Brass Republic', level: 2 })).toBeVisible()
  const label = album.getByRole('button', { name: 'Blue Lantern' })
  const pane = album.locator('[data-nav-scroll="album"]')
  // To the bottom, once the tracks have loaded and the page stopped growing.
  await expect.poll(async () => {
    const before = await pane.evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop })
    await page.waitForTimeout(200)
    return before > 50 && before === await pane.evaluate(el => el.scrollTop)
  }).toBe(true)
  // Bring the label to the middle, clear of the pinned header, so the tap
  // below doesn't scroll to reach it.
  await label.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const scrolled = await pane.evaluate(el => el.scrollTop)
  expect(scrolled).toBeGreaterThan(50)

  await label.tap()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toContainText('Album')
  await page.getByRole('button', { name: 'Back', exact: true }).tap()
  await expect(album.getByRole('heading', { name: 'Brass Republic', level: 2 })).toBeVisible()
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(scrolled)
})

// Long press (#348): hold a finger still on the element's middle.
// A Home tile on screen: the tab panes sit side by side (#326).
async function homeTile(page) {
  const tiles = page.locator('[data-testid^="album-item-"]')
  const width = page.viewportSize().width
  await tiles.first().waitFor()
  for (let i = 0; i < await tiles.count(); i++) {
    const box = await tiles.nth(i).boundingBox()
    if (box && box.x >= 0 && box.x + box.width <= width) return tiles.nth(i)
  }
  throw new Error('no Home tile on screen')
}

async function longPress(page, locator, ms = 700) {
  const box = await locator.boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const point = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 40) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await page.waitForTimeout(ms)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test('long press on a Home tile opens the album menu; it sets rotation from a sheet', async ({ page }) => {
  await openApp(page)
  const tile = await homeTile(page)
  await longPress(page, tile)
  const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Set rotation' }) })
  await expect(menu).toBeVisible()
  await expect(page.getByTestId('album-page')).toHaveCount(0)
  await menu.getByRole('menuitem', { name: 'Set rotation' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Rotation' })
  await sheet.getByRole('menuitemradio', { name: 'High' }).tap()
  await expect(sheet).toHaveCount(0)
  // A short tap still opens the album.
  await tile.tap()
  await expect(page.getByTestId('album-page')).toBeVisible()
})

test('long press on a Library grid tile goes to the artist', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await page.getByRole('radio', { name: 'Grid view' }).tap()
  const tile = page.locator('[data-testid^="library-tile-"]').first()
  await longPress(page, tile.locator('[data-tile-cover]'))
  const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Go to artist' }) })
  await menu.getByRole('menuitem', { name: 'Go to artist' }).tap()
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible()
})

test('tapping the tab you are on goes back to its list, then scrolls it to the top (#343)', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  const pane = page.locator('[data-tab="albums"]')
  await pane.evaluate(el => { el.scrollTop = 600 })
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBeGreaterThan(0)

  // An album page: the tab takes you back to the list, still scrolled.
  await pane.locator('[data-testid^="album-card-"], [data-testid^="library-row-"]').nth(8).tap({ position: { x: 20, y: 20 } })
  await expect(page.getByTestId('album-page')).toBeVisible()
  await tab(page, 'Library')
  await expect(page.getByTestId('album-page')).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  expect(await pane.evaluate(el => el.scrollTop)).toBeGreaterThan(0)

  // On the list: to the top.
  await tab(page, 'Library')
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(0)
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
})

test('tapping Home on Home scrolls the open section to the top (#343)', async ({ page }) => {
  await openApp(page)
  await page.getByRole('tab', { name: 'Lost' }).tap()
  await expect(page.getByRole('tab', { name: 'Lost', selected: true })).toBeVisible()
  const pane = page.locator('[data-tab="rediscover"]')
  await pane.evaluate(el => { el.scrollTop = 300 })
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await tab(page, 'Home')
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(0)
  await expect(page.getByRole('tab', { name: 'Lost', selected: true })).toBeVisible()
})

test('tapping the open top tab scrolls its list to the top (#343)', async ({ page }) => {
  await openApp(page)
  await page.getByRole('tab', { name: 'Lost' }).tap()
  await expect(page.getByRole('tab', { name: 'Lost', selected: true })).toBeVisible()
  const lost = page.locator('[data-tab="rediscover"]')
  await lost.evaluate(el => { el.scrollTop = 300 })
  await expect.poll(() => lost.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await page.getByRole('tab', { name: 'Lost' }).tap()
  await expect.poll(() => lost.evaluate(el => el.scrollTop)).toBe(0)

  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  const albums = page.locator('[data-tab="albums"]')
  await albums.evaluate(el => { el.scrollTop = 600 })
  await expect.poll(() => albums.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await page.getByRole('tab', { name: 'Albums' }).tap()
  await expect.poll(() => albums.evaluate(el => el.scrollTop)).toBe(0)
})

// Demo covers are bundled 240px JPEGs (#378); lists, Now Playing and the
// album page all show them.
test('Now Playing, the album page and lists show the bundled demo covers (#378)', async ({ page }) => {
  await openApp(page)
  const tile = page.locator('[data-testid^="album-item-"]:visible img').first()
  await expect.poll(() => tile.getAttribute('src')).toMatch(/\.jpg$|^data:image\/jpeg/)

  await miniBar(page).getByText('Atlas (Interlude)').tap()
  const full = page.getByRole('dialog', { name: 'Now playing' })
  const art = full.getByRole('img', { name: 'Album art' })
  await expect(art).toBeVisible()
  await expect(art).toHaveAttribute('src', /\.jpg$|^data:image\/jpeg/)
  await full.getByRole('button', { name: 'Close now playing' }).tap()

  await tab(page, 'Library')
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await card(page, 'Brass Republic').getByText('Brass Republic', { exact: true }).tap()
  const cover = page.getByTestId('album-page').getByRole('img', { name: 'Brass Republic' })
  await expect(cover).toBeVisible()
  await expect(cover).toHaveAttribute('src', /\.jpg$|^data:image\/jpeg/)
})

// Hold a one-finger swipe halfway across Home's tabs and read the labels.
test('the tab label highlight fades across while a swipe is held (#350)', async ({ page }) => {
  await openApp(page)
  const tabs = page.getByRole('tablist').first()
  const color = name => tabs.getByRole('tab', { name }).evaluate(el => getComputedStyle(el).color)
  await expect(page.getByRole('tab', { name: 'Added', selected: true })).toBeVisible()
  const bright = await color('Added')
  const dim = await color('Played')
  expect(bright).not.toBe(dim)

  const box = await page.locator('[data-testid^="album-item-"]:visible').first().boundingBox()
  const width = page.viewportSize().width
  const y = box.y + Math.min(box.height / 2, 200)
  const cdp = await page.context().newCDPSession(page)
  const at = x => ({ touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(width * 0.85) })
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(width * 0.85 - (width * 0.6 * i) / 10) })
  }
  // Mid-swipe, both labels sit between bright and dim.
  await expect.poll(async () => [await color('Added'), await color('Played')].every(c => c !== bright && c !== dim)).toBe(true)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expect(page.getByRole('tab', { name: 'Played', selected: true })).toBeVisible()
  await expect.poll(() => color('Played')).toBe(bright)
  await expect.poll(() => color('Added')).toBe(dim)
})

// A finger that scrolls the list must not flash the tile it started on;
// one that rests on a tile shows it pressed (#338).
test('scrolling does not flash tiles as pressed; a resting finger does (#338)', async ({ page }) => {
  await openApp(page)
  await tab(page, 'Library')
  const row = page.locator('[data-tab="albums"] [data-testid^="library-row-"]').nth(2)
  await expect(row).toBeVisible()
  const box = await row.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.evaluate(() => {
    window.__pressed = 0
    new MutationObserver(list => {
      for (const m of list) if (m.target.hasAttribute('data-pressed')) window.__pressed++
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-pressed'] })
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 25 }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.__pressed)).toBe(0)

  // Wait for the fling to stop (a touch on a moving list only stops it),
  // then rest a finger where the row was: another row is there now (the
  // list is virtual, so the row itself may have scrolled out of the DOM).
  const pane = page.locator('[data-tab="albums"]')
  await expect.poll(async () => {
    const before = await pane.evaluate(el => el.scrollTop)
    await page.waitForTimeout(250)
    return before === await pane.evaluate(el => el.scrollTop)
  }).toBe(true)
  expect(await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('[data-testid^="library-row-"]'), [x, y])).toBe(true)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await expect.poll(() => page.evaluate(() => window.__pressed)).toBeGreaterThan(0)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
})
