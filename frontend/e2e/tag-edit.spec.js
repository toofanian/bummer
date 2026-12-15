// Edit mode in the Library filter (#275): drag tags and folders into order and
// into folders. Desktop project.
import { test, expect, openLibrary, filterTree, tagRow, waitForSaved } from './fixtures'

// Drag a row by its handle so the dragged row's middle ends at `fraction` of
// the target row's height (0.5 = the middle).
async function drag(page, name, targetName, fraction = 0.5) {
  const handle = page.getByRole('button', { name: `Drag ${name}`, exact: true })
  const from = await handle.boundingBox()
  const to = await tagRow(page, targetName).first().boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 8, { steps: 3 })
  await page.mouse.move(from.x + from.width / 2, to.y + to.height * fraction, { steps: 12 })
  await page.mouse.up()
}

const folderIdsOf = (state, name) => {
  const id = state.collections.find(c => c.name === name).id
  return state.collectionTags.filter(r => r.collection_id === id).map(r => state.tags.find(t => t.id === r.tag_id)?.name)
}

test('Edit mode drags a tag into a folder, and it stays there after a reload', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await expect(page.getByRole('button', { name: 'Done editing tags' })).toBeVisible()
  await drag(page, 'Car', 'Moods')
  await waitForSaved(page, s => folderIdsOf(s, 'Car').includes('Moods'))
  await page.getByRole('button', { name: 'Done editing tags' }).click()

  await openLibrary(page)
  await tagRow(page, 'Moods').click()
  const moods = await tagRow(page, 'Moods').boundingBox()
  const car = await tagRow(page, 'Car').boundingBox()
  expect(car.y).toBeGreaterThan(moods.y)
})

test('Edit mode reorders tags, and the order survives a reload', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await drag(page, 'Unlistened', 'Everything I love', 0.2)
  await waitForSaved(page, s => {
    const order = [...s.collections].sort((a, b) => a.position - b.position).map(c => c.name)
    return order.indexOf('Unlistened') < order.indexOf('Everything I love')
  })
  await openLibrary(page)
  const names = await filterTree(page).getByRole('treeitem').locator('span.truncate').allInnerTexts()
  expect(names.indexOf('Unlistened')).toBe(names.indexOf('Everything I love') - 1)
})

test('Edit mode moves a folder into another folder', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await drag(page, 'Empty folder', 'Archive')
  await waitForSaved(page, s => {
    const archive = s.tags.find(t => t.name === 'Archive')
    return s.tags.find(t => t.name === 'Empty folder')?.parent_tag_id === archive.id
  })
})

test('rows do not change the filter while editing', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await tagRow(page, 'Car').click()
  await expect(page.getByRole('button', { name: 'All albums', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Add tag or folder' })).toHaveCount(0)
})
