// Tags (UI name for collections) and folders, managed from the Library
// filter (#263).
import { test, expect, openCollections, openLibrary, albumRow, albumRows, waitForSaved, tagRow, tagMenu, newFromFilter, filterTree } from './fixtures'

const hasCollection = name => state => state.collections.some(c => c.name === name)

async function addToCollectionFromLibrary(page, albumTitle, collectionName) {
  await page.getByRole('textbox', { name: 'Search…' }).fill(albumTitle)
  const row = albumRow(page, albumTitle)
  await row.getByRole('button', { name: /^(Add tag|\d+ tags?)$/ }).click()
  const picker = page.getByRole('dialog', { name: `Tags for ${albumTitle}` })
  await picker.getByPlaceholder('Find a tag…').fill(collectionName)
  await picker.getByRole('checkbox', { name: collectionName, exact: true }).check()
  // The picker stays open for more tags; a click outside closes it.
  await page.getByTestId('tag-picker-backdrop').click({ position: { x: 10, y: 300 } })
  await expect(picker).toHaveCount(0)
}

async function backToLibrary(page) {
  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
}

test('the filter shows seeded folders and tags', async ({ page }) => {
  await openCollections(page)
  for (const folder of ['Moods', 'Genres', 'Archive', 'Empty folder']) {
    await expect(filterTree(page).getByRole('button', { name: `Expand ${folder}` })).toBeVisible()
  }
  await expect(tagRow(page, 'Everything I love')).toBeVisible()
  await expect(tagRow(page, 'Empty for now')).toBeVisible()
})

test('create a tag, and it is still there after a reload', async ({ page }) => {
  await openCollections(page)
  await newFromFilter(page, 'tag', 'Sunday morning')
  await expect(tagRow(page, 'Sunday morning')).toBeVisible()
  await waitForSaved(page, hasCollection('Sunday morning'))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(tagRow(page, 'Sunday morning')).toBeVisible()
})

test('picking a tag filters the album list; All albums clears it', async ({ page }) => {
  await openCollections(page)
  await tagRow(page, 'Just one').click()
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Cumbia del Sol')
  await page.getByRole('button', { name: 'All albums', exact: true }).click()
  await expect.poll(() => albumRows(page).count()).toBeGreaterThan(1)
})

test('open a tag page, see its albums, and go back', async ({ page }) => {
  await openCollections(page)
  await tagMenu(page, 'Just one', 'Open tag page')
  await expect(page.getByPlaceholder('Tag name')).toHaveValue('Just one')
  await expect(page.getByText('1 albums')).toBeVisible()
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Cumbia del Sol')
  await backToLibrary(page)
})

test('an empty tag says so', async ({ page }) => {
  await openCollections(page)
  await tagRow(page, 'Empty for now').click()
  await expect(page.getByText('No albums with this tag yet.')).toBeVisible()
})

test('add an album to a tag from the library', async ({ page }) => {
  await openLibrary(page)
  await addToCollectionFromLibrary(page, 'Basement Tapes (No Cover)', 'Empty for now')
  await expect(albumRow(page, 'Basement Tapes (No Cover)').getByRole('button', { name: '1 tag' })).toBeVisible()

  await page.getByRole('textbox', { name: 'Search…' }).fill('')
  await tagRow(page, 'Empty for now').click()
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Basement Tapes (No Cover)')
})

test('create a new tag from the tag picker', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Bootleg')
  await albumRow(page, 'Bootleg').getByRole('button', { name: 'Add tag' }).click()
  const picker = page.getByRole('dialog', { name: 'Tags for Bootleg' })
  await picker.getByPlaceholder('Find a tag…').fill('Late night drives')
  await picker.getByRole('button', { name: 'New tag “Late night drives”' }).click()
  // The tag is created and the album added to it.
  await expect(albumRow(page, 'Bootleg').getByRole('button', { name: '1 tag' })).toBeVisible()
  await expect(picker.getByRole('checkbox', { name: 'Late night drives' })).toBeChecked()
  await page.keyboard.press('Escape')

  await page.getByRole('textbox', { name: 'Search…' }).fill('')
  await tagRow(page, 'Late night drives').click()
  await expect(albumRows(page).first()).toContainText('Bootleg')
})

test('rename a tag and set its description', async ({ page }) => {
  await openCollections(page)
  await tagMenu(page, 'Car', 'Open tag page')
  const name = page.getByPlaceholder('Tag name')
  await name.fill('Road trip')
  await name.press('Enter')
  const desc = page.getByPlaceholder('Add a description…')
  await desc.fill('For long drives')
  await desc.press('Enter')

  await backToLibrary(page)
  await expect(tagRow(page, 'Road trip')).toBeVisible()
  await expect(tagRow(page, 'Car')).toHaveCount(0)
  await waitForSaved(page, state => state.collections.some(c => c.name === 'Road trip' && c.description === 'For long drives'))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await tagMenu(page, 'Road trip', 'Open tag page')
  await expect(page.getByPlaceholder('Add a description…')).toHaveValue('For long drives')
})

test('delete a tag from its menu', async ({ page }) => {
  await openCollections(page)
  await tagMenu(page, 'Gifts to buy on vinyl', 'Delete tag')
  await page.getByRole('menuitem', { name: 'Delete “Gifts to buy on vinyl”?' }).click()
  await expect(tagRow(page, 'Gifts to buy on vinyl')).toHaveCount(0)
  await waitForSaved(page, state => !hasCollection('Gifts to buy on vinyl')(state))

  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(filterTree(page).getByRole('treeitem').first()).toBeVisible()
  await expect(tagRow(page, 'Gifts to buy on vinyl')).toHaveCount(0)
})

test('open nested folders in the filter', async ({ page }) => {
  await openCollections(page)
  const expandNames = async () => filterTree(page).getByRole('button', { name: /^Expand / }).evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')))
  const topLevel = await expandNames()
  const rowsBefore = await filterTree(page).getByRole('treeitem').count()
  await filterTree(page).getByRole('button', { name: 'Expand Genres' }).click()
  await expect.poll(() => filterTree(page).getByRole('treeitem').count()).toBeGreaterThan(rowsBefore)
  // Genres holds sub-folders, which open in turn.
  const nested = (await expandNames()).filter(n => !topLevel.includes(n))
  expect(nested.length).toBeGreaterThan(0)
  await filterTree(page).getByRole('button', { name: nested[0] }).click()
  await expect(filterTree(page).getByRole('button', { name: nested[0].replace('Expand', 'Collapse') })).toBeVisible()
  await filterTree(page).getByRole('button', { name: 'Collapse Genres' }).click()
  await expect(filterTree(page).getByRole('treeitem')).toHaveCount(rowsBefore)
})

test('picking an empty folder says so', async ({ page }) => {
  await openCollections(page)
  await tagRow(page, 'Empty folder').click()
  await expect(page.getByText('No albums in this folder yet.')).toBeVisible()
})

test('create a folder and file a tag in it', async ({ page }) => {
  await openCollections(page)
  await newFromFilter(page, 'folder', 'Seasonal')
  await expect(filterTree(page).getByRole('button', { name: 'Expand Seasonal' })).toBeVisible()

  await tagMenu(page, 'Empty for now', 'Open tag page')
  await expect(page.getByTestId('collection-folder-picker')).toContainText('Not in a folder')
  await page.getByRole('button', { name: 'Add to folder' }).click()
  const picker = page.getByRole('dialog', { name: 'Add to Folder' }).or(page.getByLabel('Add to Folder'))
  await picker.getByRole('button', { name: 'Seasonal', exact: true }).click()
  await picker.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('collection-folder-picker')).toContainText('In: Seasonal')

  await backToLibrary(page)
  // Filed tags leave the top level...
  await expect(tagRow(page, 'Empty for now')).toHaveCount(0)
  // ...and show up inside the folder.
  await filterTree(page).getByRole('button', { name: 'Expand Seasonal' }).click()
  await expect(tagRow(page, 'Empty for now')).toBeVisible()
})

test('a folder made while a folder is picked goes inside it', async ({ page }) => {
  await openCollections(page)
  await tagRow(page, 'Moods').click()
  await newFromFilter(page, 'folder', 'Rainy days')
  // Picking Moods opened it, so the new folder shows inside it.
  await expect(filterTree(page).getByRole('button', { name: 'Expand Rainy days' })).toBeVisible()
  await filterTree(page).getByRole('button', { name: 'Collapse Moods' }).click()
  await expect(filterTree(page).getByRole('button', { name: 'Expand Rainy days' })).toHaveCount(0)
})

test('Genres and Decades filter the list and every tab', async ({ page }) => {
  await openLibrary(page)
  const decades = page.getByRole('group', { name: 'Decades' })
  await decades.getByRole('button').first().click()
  const decade = await decades.getByRole('button', { pressed: true }).textContent()
  for (const row of await albumRows(page).all()) {
    await expect(row.getByTestId('album-year')).toContainText(decade.slice(0, 3))
  }
  await page.getByRole('tab', { name: 'Labels' }).click()
  await expect(page.locator('[data-testid^="label-row-"]').first().getByTestId('group-albums')).toHaveAttribute('aria-label', / of \d+ album/)
  await page.getByRole('group', { name: 'Genres' }).getByRole('button', { name: 'Indie Folk' }).click()
  await expect(page.getByRole('group', { name: 'Genres' }).getByRole('button', { name: 'Indie Folk' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-testid^="label-row-"]').first()).toBeVisible()
})
