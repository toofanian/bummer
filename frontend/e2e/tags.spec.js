// The Tags section (#354): the tag tree; folders open in place, a tag opens
// as its own page. Desktop project; the phone flow is in mobile.spec.js.
import { test, expect, openApp, waitForSaved } from './fixtures'

const tree = page => page.getByRole('tree', { name: 'Tags' })
const row = (page, name) => tree(page).getByRole('treeitem').filter({ has: page.locator('.font-semibold', { hasText: new RegExp(`^${name}$`) }) })

async function openTags(page) {
  await openApp(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Tags' }).click()
  await expect(tree(page).getByRole('treeitem').first()).toBeVisible()
}

// Tags in no folder sit in "No folder".
async function openTag(page, name) {
  if (!(await row(page, name).count())) await row(page, 'No folder').click()
  await row(page, name).click()
}

test('a tag opens as its own page, and Back returns to the tree as it was', async ({ page }) => {
  await openTags(page)
  // Tags in no folder are grouped under "No folder", after the real folders.
  await expect(tree(page).getByRole('treeitem').last()).toContainText('No folder')
  await row(page, 'Moods').click()
  await expect(row(page, 'Calm')).toBeVisible()
  await openTag(page, 'Car')
  await expect(tree(page)).toHaveCount(0)
  const pane = page.getByTestId('tag-albums')
  await expect(pane.getByRole('heading', { name: 'Car' })).toBeVisible()
  await expect(pane.getByText('20 albums')).toBeVisible()
  await expect(pane.locator('[data-testid^="library-tile-"]').first()).toBeVisible()
  await page.getByTestId('page-bar').getByRole('button', { name: 'Back' }).click()
  await expect(row(page, 'Calm')).toBeVisible()
  await expect(row(page, 'Car')).toBeVisible()
})

test('dragging a tag into "No folder" takes it out of its folders', async ({ page }) => {
  await openTags(page)
  await row(page, 'Moods').click()
  await row(page, 'No folder').click()
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await expect(page.getByRole('button', { name: 'Drag No folder' })).toHaveCount(0)
  const handle = page.getByRole('button', { name: 'Drag Dinner party', exact: true })
  const from = await handle.boundingBox()
  const to = await row(page, 'No folder').boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 8, { steps: 3 })
  await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 12 })
  await page.mouse.up()
  await waitForSaved(page, s => {
    const id = s.collections.find(c => c.name === 'Dinner party').id
    const moods = s.tags.find(t => t.name === 'Moods').id
    return !s.collectionTags.some(r => r.collection_id === id && r.tag_id === moods)
  })
})

test('an album opened from a tag comes back to that tag', async ({ page }) => {
  await openTags(page)
  await openTag(page, 'Car')
  await page.getByTestId('tag-albums').locator('[data-testid^="library-tile-"]').first().click()
  const album = page.getByTestId('album-page')
  await expect(album).toBeVisible()
  await album.getByRole('button', { name: 'Back' }).click()
  await expect(album).toHaveCount(0)
  await expect(page.getByTestId('tag-albums').getByRole('heading', { name: 'Car' })).toBeVisible()
})

test('a tag link on an album page opens the tag here, with Back to the album', async ({ page }) => {
  await openTags(page)
  await openTag(page, 'Car')
  await page.getByTestId('tag-albums').locator('[data-testid^="library-tile-"]').first().click()
  const album = page.getByTestId('album-page')
  await album.getByRole('button', { name: 'Car', exact: true }).click()
  await expect(album).toHaveCount(0)
  const bar = page.getByTestId('page-bar')
  await expect(bar.getByRole('button', { name: 'Back' })).toHaveText(/Album/i)
  await bar.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId('album-page')).toBeVisible()
})

test('makes a tag and renames it from the Tags section', async ({ page }) => {
  await openTags(page)
  await page.getByRole('button', { name: 'Add tag or folder' }).click()
  await page.getByRole('menuitem', { name: 'New tag' }).click()
  const input = page.getByPlaceholder('New tag name')
  await input.fill('Road trip')
  await input.press('Enter')
  await waitForSaved(page, s => s.collections.some(c => c.name === 'Road trip'))
  await row(page, 'No folder').click()
  await expect(row(page, 'Road trip')).toBeVisible()

  await page.getByRole('button', { name: 'Edit tags' }).click()
  await row(page, 'Road trip').click()
  const box = page.getByRole('textbox', { name: 'Rename Road trip' })
  await box.fill('Long drives')
  await box.press('Enter')
  await waitForSaved(page, s => s.collections.some(c => c.name === 'Long drives'))
  await page.getByRole('button', { name: 'Done editing tags' }).click()
  await expect(row(page, 'Long drives')).toBeVisible()
})
