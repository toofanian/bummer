import { test, expect, openApp, playbackBar, waitForSaved, demoState } from './fixtures'

test('a home album opens its page, and Play there plays it and logs the play', async ({ page }) => {
  await openApp(page)
  const before = (await page.evaluate(() => localStorage.getItem('bummer_demo_state_v2'))) ? (await demoState(page)).playHistory.length : null
  const tile = page.locator('[data-testid^="album-item-"]').filter({ has: page.getByRole('img', { name: 'Brass Republic' }) }).first()
  await tile.click()
  await page.getByTestId('album-page').getByRole('button', { name: 'Play', exact: true }).click()
  await expect(playbackBar(page)).toContainText('Kwame Asante Big Band')
  await waitForSaved(page, state => state.playHistory.length > (before ?? 0) && state.playHistory.some(p => p.album_id === state.playback.album_id))
})

test('the now playing pane opens and closes', async ({ page }) => {
  await openApp(page)
  await playbackBar(page).getByRole('button', { name: 'Now playing' }).click()
  const pane = page.getByRole('complementary', { name: 'Now playing' })
  await expect(pane).toBeVisible()
  await expect(pane).toContainText('Juniper Wren')
  await pane.getByRole('button', { name: 'Close now playing' }).click()
  await expect(page.getByRole('complementary', { name: 'Now playing' })).toHaveCount(0)
})

test('demo Reset throws away changes', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New collection' }).click()
  await page.getByPlaceholder('Collection name…').fill('Throwaway')
  await page.getByPlaceholder('Collection name…').press('Enter')
  await waitForSaved(page, state => state.collections.some(c => c.name === 'Throwaway'))

  await page.locator('[data-demo-badge]').getByRole('button', { name: 'Reset' }).click()
  await expect(page.locator('[data-demo-badge]')).toBeVisible()
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Open folder Moods' })).toBeVisible()
  await expect(page.getByText('Throwaway')).toHaveCount(0)
})
