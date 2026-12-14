import { test, expect, openCollections, openLibrary, albumRow, albumRows, waitForSaved } from './fixtures'

async function newCollection(page, name) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New collection' }).click()
  const input = page.getByPlaceholder('Collection name…')
  await input.fill(name)
  await input.press('Enter')
}

async function newFolder(page, name) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New folder' }).click()
  const input = page.getByPlaceholder('Folder name…')
  await input.fill(name)
  await input.press('Enter')
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A grid card's accessible name is its cover titles followed by its name.
function collectionCard(page, name) {
  return page.getByTestId('collections-content')
    .getByRole('button', { name: new RegExp(`(^|\\s)${escapeRe(name)}$`) })
}

const hasCollection = name => state => state.collections.some(c => c.name === name)

async function addToCollectionFromLibrary(page, albumTitle, collectionName) {
  await page.getByRole('textbox', { name: 'Search…' }).fill(albumTitle)
  const row = albumRow(page, albumTitle)
  await row.getByRole('button', { name: /^(Add to collection|\d+ collections)$/ }).click()
  await page.getByRole('button', { name: 'Add to Collection', exact: true }).click()
  const picker = page.getByRole('listbox', { name: 'Collection picker' })
  await picker.getByPlaceholder('Search or create collection...').fill(collectionName)
  await picker.getByRole('option', { name: collectionName, exact: true }).click()
  // Picking a collection adds the selection and closes the picker.
  await expect(picker).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Clear selection' })).toHaveCount(0)
}

test('the collections page shows seeded folders and collections', async ({ page }) => {
  await openCollections(page)
  for (const folder of ['Moods', 'Genres', 'Archive', 'Empty folder']) {
    await expect(page.getByRole('button', { name: `Open folder ${folder}` })).toBeVisible()
  }
  await expect(collectionCard(page, 'Everything I love')).toBeVisible()
  await expect(collectionCard(page, 'Empty for now')).toBeVisible()
})

test('create a collection, and it is still there after a reload', async ({ page }) => {
  await openCollections(page)
  await newCollection(page, 'Sunday morning')
  await expect(collectionCard(page, 'Sunday morning')).toBeVisible()
  await waitForSaved(page, hasCollection('Sunday morning'))

  await page.reload()
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await expect(collectionCard(page, 'Sunday morning')).toBeVisible()
})

test('open a collection, see its albums, and go back', async ({ page }) => {
  await openCollections(page)
  await collectionCard(page, 'Just one').click()
  await expect(page.getByPlaceholder('Collection name')).toHaveValue('Just one')
  await expect(page.getByText('1 albums')).toBeVisible()
  await expect(albumRows(page)).toHaveCount(1)
  await expect(albumRows(page).first()).toContainText('Cumbia del Sol')

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible()
})

test('an empty collection says so', async ({ page }) => {
  await openCollections(page)
  await collectionCard(page, 'Empty for now').click()
  await expect(page.getByText('0 albums')).toBeVisible()
  await expect(albumRows(page)).toHaveCount(0)
})

test('add an album to a collection from the library', async ({ page }) => {
  await openLibrary(page)
  await addToCollectionFromLibrary(page, 'Basement Tapes (No Cover)', 'Empty for now')
  await expect(albumRow(page, 'Basement Tapes (No Cover)').getByRole('button', { name: '1 collections' })).toBeVisible()

  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await collectionCard(page, 'Empty for now').click()
  await expect(page.getByText('1 albums')).toBeVisible()
  await expect(albumRows(page).first()).toContainText('Basement Tapes (No Cover)')
})

test('create a new collection from the collection picker', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Bootleg')
  await albumRow(page, 'Bootleg').getByRole('button', { name: 'Add to collection' }).click()
  await page.getByRole('button', { name: 'Add to Collection', exact: true }).click()
  const picker = page.getByRole('listbox', { name: 'Collection picker' })
  await picker.getByPlaceholder('Search or create collection...').fill('Late night drives')
  await picker.getByRole('option', { name: 'Create "Late night drives"' }).click()
  // The collection is created, the album added to it and the picker closed.
  await expect(picker).toHaveCount(0)
  await expect(albumRow(page, 'Bootleg').getByRole('button', { name: '1 collections' })).toBeVisible()

  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await collectionCard(page, 'Late night drives').click()
  await expect(albumRows(page).first()).toContainText('Bootleg')
})

test('rename a collection and set its description', async ({ page }) => {
  await openCollections(page)
  await collectionCard(page, 'Car').click()
  const name = page.getByPlaceholder('Collection name')
  await name.fill('Road trip')
  await name.press('Enter')
  const desc = page.getByPlaceholder('Add a description…')
  await desc.fill('For long drives')
  await desc.press('Enter')

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(collectionCard(page, 'Road trip')).toBeVisible()
  await expect(collectionCard(page, 'Car')).toHaveCount(0)
  await waitForSaved(page, state => state.collections.some(c => c.name === 'Road trip' && c.description === 'For long drives'))

  await page.reload()
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await collectionCard(page, 'Road trip').click()
  await expect(page.getByPlaceholder('Add a description…')).toHaveValue('For long drives')
})

test('delete a collection from the list view', async ({ page }) => {
  await openCollections(page)
  await page.getByRole('button', { name: 'List view' }).click()
  const row = page.getByTestId('collections-content').locator('div.group').filter({ hasText: 'Gifts to buy on vinyl' })
  await row.hover()
  await row.getByRole('button', { name: 'More options' }).click()
  await row.getByRole('button', { name: 'Delete', exact: true }).click()
  await row.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(page.getByText('Gifts to buy on vinyl')).toHaveCount(0)
  await waitForSaved(page, state => !hasCollection('Gifts to buy on vinyl')(state))

  await page.reload()
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await expect(page.getByText('Gifts to buy on vinyl')).toHaveCount(0)
})

test('the list/grid choice is remembered', async ({ page }) => {
  await openCollections(page)
  await page.getByRole('button', { name: 'List view' }).click()
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true')
})

test('browse into nested folders and back out with the breadcrumb', async ({ page }) => {
  await openCollections(page)
  await page.getByRole('button', { name: 'Open folder Genres' }).click()
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(crumbs.getByRole('heading', { name: 'Genres' })).toBeVisible()

  // Walk down the first sub-folder chain as far as it goes.
  let depth = 0
  while (await page.getByRole('button', { name: /^Open folder / }).count() > 0 && depth < 6) {
    await page.getByRole('button', { name: /^Open folder / }).first().click()
    depth++
  }
  expect(depth).toBeGreaterThan(0)
  await expect(crumbs.getByRole('button', { name: 'Genres' })).toBeVisible()

  await crumbs.getByRole('button', { name: 'Collections' }).click()
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible()
})

test('an empty folder says so', async ({ page }) => {
  await openCollections(page)
  await page.getByRole('button', { name: 'Open folder Empty folder' }).click()
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible()
})

test('create a folder and file a collection in it', async ({ page }) => {
  await openCollections(page)
  await newFolder(page, 'Seasonal')
  await expect(page.getByRole('button', { name: 'Open folder Seasonal' })).toBeVisible()

  await collectionCard(page, 'Empty for now').click()
  await expect(page.getByTestId('collection-folder-picker')).toContainText('Not in a folder')
  await page.getByRole('button', { name: 'Add to folder' }).click()
  const picker = page.getByRole('dialog', { name: 'Add to Folder' }).or(page.getByLabel('Add to Folder'))
  await picker.getByRole('button', { name: 'Seasonal', exact: true }).click()
  await picker.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('collection-folder-picker')).toContainText('In: Seasonal')

  await page.getByRole('button', { name: '← Back' }).click()
  // Filed collections leave the root level...
  await expect(collectionCard(page, 'Empty for now')).toHaveCount(0)
  // ...and show up inside the folder.
  await page.getByRole('button', { name: 'Open folder Seasonal' }).click()
  await expect(collectionCard(page, 'Empty for now')).toBeVisible()
})

test('creating a folder inside a folder nests it', async ({ page }) => {
  await openCollections(page)
  await page.getByRole('button', { name: 'Open folder Moods' }).click()
  await newFolder(page, 'Rainy days')
  await expect(page.getByRole('button', { name: 'Open folder Rainy days' })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Open folder Rainy days' })).toHaveCount(0)
})
