// The Tags section (#354): the tag tree with the picked tag's albums beside
// it. Desktop project; the phone flow is in mobile.spec.js.
import { test, expect, openApp, waitForSaved } from './fixtures'

const tree = page => page.getByRole('tree', { name: 'Tags' })
const row = (page, name) => tree(page).getByRole('treeitem').filter({ has: page.locator('.font-semibold', { hasText: new RegExp(`^${name}$`) }) })

async function openTags(page) {
  await openApp(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Tags' }).click()
  await expect(tree(page).getByRole('treeitem').first()).toBeVisible()
}

test('shows the tag tree and the picked tag\'s albums beside it', async ({ page }) => {
  await openTags(page)
  // Opens on the first tag.
  await expect(page.getByTestId('tag-albums').getByRole('heading')).toBeVisible()
  await row(page, 'Car').click()
  const pane = page.getByTestId('tag-albums')
  await expect(pane.getByRole('heading', { name: 'Car' })).toBeVisible()
  await expect(pane.getByText('20 albums')).toBeVisible()
  await expect(pane.locator('[data-testid^="library-tile-"]').first()).toBeVisible()
  await expect(row(page, 'Car')).toHaveAttribute('aria-selected', 'true')
})

test('an album opened from a tag comes back to that tag', async ({ page }) => {
  await openTags(page)
  await row(page, 'Car').click()
  await page.getByTestId('tag-albums').locator('[data-testid^="library-tile-"]').first().click()
  const album = page.getByTestId('album-page')
  await expect(album).toBeVisible()
  await album.getByRole('button', { name: 'Back' }).click()
  await expect(album).toHaveCount(0)
  await expect(page.getByTestId('tag-albums').getByRole('heading', { name: 'Car' })).toBeVisible()
})

test('a tag link on an album page opens the tag here, with Back to the album', async ({ page }) => {
  await openTags(page)
  await row(page, 'Car').click()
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
