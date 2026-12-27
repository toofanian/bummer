import { test, expect, openApp, playbackBar, waitForSaved, newFromFilter, tagRow, openDemoSettings } from './fixtures'

test('a home album opens its page, and Play there plays it', async ({ page }) => {
  await openApp(page)
  const tile = page.locator('[data-testid^="album-item-"]').filter({ has: page.getByRole('img', { name: 'Brass Republic' }) }).first()
  await tile.click()
  await page.getByTestId('album-page').getByRole('button', { name: 'Play', exact: true }).click()
  await expect(playbackBar(page)).toContainText('Kwame Asante Big Band')
})

test('the now playing pane opens and closes', async ({ page }) => {
  await openApp(page)
  await playbackBar(page).getByRole('button', { name: 'Now playing', exact: true }).click()
  const pane = page.getByRole('complementary', { name: 'Now playing' })
  await expect(pane).toBeVisible()
  await expect(pane).toContainText('Juniper Wren')
  await pane.getByRole('button', { name: 'Close now playing' }).click()
  await expect(page.getByRole('complementary', { name: 'Now playing' })).toHaveCount(0)
})

test('demo Reset throws away changes', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await newFromFilter(page, 'tag', 'Throwaway')
  await waitForSaved(page, state => state.collections.some(c => c.name === 'Throwaway'))

  const demo = await openDemoSettings(page)
  await demo.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Expand Moods' })).toBeVisible()
  await expect(tagRow(page, 'Throwaway')).toHaveCount(0)
})
