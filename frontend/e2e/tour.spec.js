// First-time walkthrough (#355): a guided tour on the real app, opened from
// Settings; each step lights up the part of the app it talks about.
import { test, expect, openApp } from './fixtures'

test('the tour walks the app from Settings and ends with Done', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: /Take the tour/ }).click()
  await expect(page.getByRole('dialog', { name: 'Welcome to Bummer' })).toBeVisible()

  const titles = []
  for (let i = 0; i < 20; i++) {
    const dialog = page.getByRole('dialog')
    titles.push(await dialog.locator('#tour-title').textContent())
    const done = dialog.getByRole('button', { name: 'Done' })
    if (await done.count()) { await done.click(); break }
    // A tap anywhere on the dimmed screen goes on too.
    if (i === 1) await page.mouse.click(5, 450)
    else await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(page.getByRole('dialog').locator('#tour-title')).not.toHaveText(titles.at(-1))
  }
  expect(titles).toEqual(['Welcome to Bummer', 'Playback', 'Home', 'Rows', 'Albums', 'Library', 'Filter', 'Rotation', 'Tags', 'Digest', 'That’s it'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the Filter step opens the Library and lights up the filter', async ({ page }) => {
  await openApp(page, '/?tour=1')
  for (let i = 0; i < 6; i++) await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('dialog', { name: 'Filter' })).toBeVisible()
  // The spotlight settles around the filter.
  await expect.poll(async () => {
    const tabs = await page.locator('[data-tour="library-filter"]').first().boundingBox()
    const spot = await page.locator('[data-tour-overlay] > div').first().boundingBox()
    // (kept 2px inside the screen at the top edge)
    return !!spot && spot.x <= tabs.x && spot.x + spot.width >= tabs.x + tabs.width &&
      spot.y <= tabs.y + 2 && spot.y + spot.height >= tabs.y + tabs.height
  }).toBe(true)
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
