// More phone checks for the Tags tab (#354).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp, waitForSaved } from './fixtures'

const tabBar = page => page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
const tree = page => page.getByRole('tree', { name: 'Tags' })
const row = (page, name) => tree(page).getByRole('treeitem').filter({ has: page.locator('.font-semibold', { hasText: new RegExp(`^${name}$`) }) })
const tagPage = page => page.getByTestId('tag-albums')

async function tab(page, name) {
  await tabBar(page).getByRole('button', { name, exact: true }).tap()
}

async function openTags(page) {
  await openApp(page)
  await tab(page, 'Tags')
  await expect(tree(page).getByRole('treeitem').first()).toBeVisible()
}

test('the Tags tab sits between Library and Digest (#354)', async ({ page }) => {
  await openApp(page)
  const names = await tabBar(page).getByRole('button').evaluateAll(els => els.map(el => el.textContent.trim()))
  const i = names.findIndex(n => /^Tags$/i.test(n))
  expect(names[i - 1]).toMatch(/^Library$/i)
  expect(names[i + 1]).toMatch(/^Digest$/i)
})

test('folders open in place; tapping Tags on a tag page goes back to the tree as it was (#343, #354)', async ({ page }) => {
  await openTags(page)
  await row(page, 'Moods').tap()
  await expect(row(page, 'Calm')).toBeVisible()
  await row(page, 'No folder').tap()
  await row(page, 'Car').tap()
  await expect(tagPage(page).getByRole('heading', { name: 'Car' })).toBeVisible()
  await expect(tree(page)).toBeHidden()

  await tab(page, 'Tags')
  await expect(tagPage(page)).toHaveCount(0)
  await expect(row(page, 'Calm')).toBeVisible()
  await expect(row(page, 'Car')).toBeVisible()
})

test('the Tags tab opens on its tree after a trip to another tab (#354)', async ({ page }) => {
  await openTags(page)
  await row(page, 'No folder').tap()
  await row(page, 'Car').tap()
  await expect(tagPage(page).getByRole('heading', { name: 'Car' })).toBeVisible()
  await tab(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await tab(page, 'Tags')
  await expect(tagPage(page)).toHaveCount(0)
  await expect(tree(page)).toBeVisible()
})

test('an album opened from a tag comes back to that tag on the phone (#354)', async ({ page }) => {
  await openTags(page)
  await row(page, 'No folder').tap()
  await row(page, 'Car').tap()
  await tagPage(page).locator('[data-testid^="library-tile-"]').first().tap({ position: { x: 30, y: 30 } })
  const album = page.getByTestId('album-page')
  await expect(album).toBeVisible()
  // The tag page's own bar stays mounted underneath: use the album's Back.
  await album.getByRole('button', { name: 'Back', exact: true }).tap()
  await expect(tagPage(page).getByRole('heading', { name: 'Car' })).toBeVisible()
})

test('makes a tag from + on the phone and it is saved (#354)', async ({ page }) => {
  await openTags(page)
  await page.getByRole('button', { name: 'Add tag or folder' }).tap()
  await page.getByRole('menuitem', { name: 'New tag' }).tap()
  const input = page.getByPlaceholder('New tag name')
  await input.fill('Road trip')
  await input.press('Enter')
  await waitForSaved(page, s => s.collections.some(c => c.name === 'Road trip'))
  await page.reload()
  await tab(page, 'Tags')
  await row(page, 'No folder').tap()
  await expect(row(page, 'Road trip')).toBeVisible()
})

test('+ New slides up a sheet with New tag, New folder and Manage folders', async ({ page }) => {
  await openTags(page)
  await page.getByRole('button', { name: 'Add tag or folder' }).tap()
  const sheet = page.getByRole('dialog', { name: 'New' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('menuitem')).toHaveText(['New tag', 'New folder', 'Manage folders'])
  await page.waitForTimeout(400)
  await sheet.getByRole('menuitem', { name: 'New folder' }).tap()
  await expect(sheet).toBeHidden()
  await expect(page.getByPlaceholder('New folder name')).toBeVisible()
})

test('recent albums along the bottom of Tags open the tag picker', async ({ page }) => {
  await openTags(page)
  const strip = page.getByTestId('tag-prompt')
  await expect(strip.getByRole('button', { name: /^Tag / }).first()).toBeVisible()
  // One button: a tap anywhere on it (here its bottom edge) switches lists.
  const toggle = strip.getByRole('button', { name: /^Showing recently/ })
  const box = await toggle.boundingBox()
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 2)
  await expect(toggle).toHaveAccessibleName(/^Showing recently played/)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 2)
  await expect(toggle).toHaveAccessibleName(/^Showing recently added/)
  await strip.getByRole('button', { name: /^Tag / }).first().tap()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toBeVisible()
  // The album shows with its artist and tag count.
  await expect(page.getByTestId('sheet-subject')).toContainText(/\S · \d+ tags?|\S · 0 tags/)
  // The sheet lists the tag tree: folders as headings, in the Tags page order.
  await expect(sheet.getByTestId('tag-picker-row').first()).toHaveText('Moods')
  await page.waitForTimeout(500)
})

test('the tag sheet list scrolls and takes taps with real touch (#410)', async ({ page }) => {
  await openTags(page)
  await page.getByTestId('tag-prompt').getByRole('button', { name: /^Tag / }).first().tap()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toBeVisible()
  await page.waitForTimeout(600)
  const list = sheet.getByTestId('tag-picker-list')
  const cdp = await page.context().newCDPSession(page)
  // Folders start closed and open on a real tap.
  const touchTap = async loc => {
    const b = await loc.boundingBox()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 40, y: b.y + b.height / 2 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  for (const name of ['No folder', 'Genres', 'Moods']) {
    const folder = sheet.getByRole('button', { name, exact: true })
    await expect(folder).toHaveAttribute('aria-expanded', 'false')
    await touchTap(folder)
    await expect(folder).toHaveAttribute('aria-expanded', 'true')
  }
  const lb = await list.boundingBox()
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
  let box = null
  let cb = null
  for (const c of await sheet.getByRole('checkbox').all()) {
    const b = await c.boundingBox()
    if (b && b.y > lb.y + 10 && b.y + b.height < lb.y + lb.height - 10) { box = b; cb = c; break }
  }
  const before = await cb.isChecked()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y: box.y + box.height / 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(cb).toBeChecked({ checked: !before })
  await cdp.detach()
})
