import { test, expect, openApp, openLibrary, playbackBar, albumRow, editDemoState } from './fixtures'

test('the playback bar shows the seeded now-playing track', async ({ page }) => {
  await openApp(page)
  const bar = playbackBar(page)
  await expect(bar.getByRole('button', { name: 'Go to now playing album' })).toContainText('Atlas (Interlude)')
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(bar.getByRole('slider', { name: 'Track progress' })).toBeVisible()
  await expect(bar.getByRole('slider', { name: 'Volume' })).toBeVisible()
})

test('pause and resume', async ({ page }) => {
  await openApp(page)
  const bar = playbackBar(page)
  await bar.getByRole('button', { name: 'Pause' }).click()
  await expect(bar.getByRole('button', { name: 'Play' })).toBeVisible()
  // Still paused after the next state poll (every 3 s).
  await page.waitForTimeout(3500)
  await expect(bar.getByRole('button', { name: 'Play' })).toBeVisible()
  await bar.getByRole('button', { name: 'Play' }).click()
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('next and previous track', async ({ page }) => {
  await openApp(page)
  const bar = playbackBar(page)
  const nowPlaying = bar.getByRole('button', { name: 'Go to now playing album' })
  await expect(nowPlaying).toContainText('Atlas (Interlude)')
  const before = await nowPlaying.innerText()

  await bar.getByRole('button', { name: 'Next track' }).click()
  await expect(nowPlaying).not.toHaveText(before)
  const next = await nowPlaying.innerText()

  await bar.getByRole('button', { name: 'Previous track' }).click()
  await expect(nowPlaying).toHaveText(before)
  expect(next).not.toEqual(before)
})

test('double-clicking an album plays it from the first track', async ({ page }) => {
  await openLibrary(page)
  await albumRow(page, 'Brass Republic').dblclick()
  const bar = playbackBar(page)
  await expect(bar).toContainText('Kwame Asante Big Band')
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
  // The playing row gets the now-playing highlight.
  await expect(albumRow(page, 'Brass Republic')).toHaveClass(/now-playing|bg-now-playing/)
  // ...and stays on that album after the next poll.
  await page.waitForTimeout(3500)
  await expect(bar).toContainText('Kwame Asante Big Band')
})

test('clicking a track plays that track', async ({ page }) => {
  await openLibrary(page)
  await albumRow(page, 'Brass Republic').getByRole('button', { name: 'Expand' }).click()
  const second = page.locator('tr.track-row').nth(1)
  const name = await second.locator('td').nth(2).innerText()
  await second.click()
  await expect(playbackBar(page)).toContainText(name)
})

test('the now-playing album link jumps to that album in the library', async ({ page }) => {
  await openApp(page)
  await playbackBar(page).getByRole('button', { name: 'Go to now playing album' }).click()
  await expect(page.getByRole('tab', { name: /^Albums/, selected: true })).toBeVisible()
  await expect(page.locator('table tbody tr.now-playing, table tbody tr.bg-now-playing').first()).toBeVisible()
})

test('the device picker lists devices and transfers playback', async ({ page }) => {
  await openApp(page)
  await playbackBar(page).getByRole('button', { name: 'Select playback device' }).click()
  const picker = page.getByRole('listbox', { name: 'Select device' })
  await expect(picker).toBeVisible()
  await expect(picker.getByRole('option', { name: 'Demo MacBook Pro' })).toHaveAttribute('aria-selected', 'true')
  await expect(picker.getByRole('option')).toHaveCount(4)

  await picker.getByRole('option', { name: 'Living Room TV' }).click()
  await playbackBar(page).getByRole('button', { name: 'Select playback device' }).click()
  await expect(page.getByRole('option', { name: 'Living Room TV' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Close device picker' }).click()
  await expect(page.getByRole('listbox', { name: 'Select device' })).toHaveCount(0)
})

test('playing with no active device asks for one, then plays there', async ({ page }) => {
  await openApp(page)
  await editDemoState(page, state => {
    state.playback.device_id = null
    state.playback.is_playing = false
  })
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await albumRow(page, 'Brass Republic').dblclick()

  const picker = page.getByRole('listbox', { name: 'Select device' })
  await expect(picker).toBeVisible()
  // A device that refuses remote playback keeps the picker open with a note.
  await picker.getByRole('option', { name: 'Kitchen Speaker (restricted)' }).click()
  await expect(picker).toContainText('This device restricts remote playback')

  await picker.getByRole('option', { name: 'Demo iPhone' }).click()
  await expect(picker).toHaveCount(0)
  await expect(playbackBar(page)).toContainText('Kwame Asante Big Band')
  await expect(playbackBar(page).getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('a play counts as a listen', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  const listens = () => albumRow(page, 'Brass Republic').locator('td').nth(6)
  const before = Number(await listens().innerText())
  await albumRow(page, 'Brass Republic').dblclick()
  await expect(listens()).toHaveText(String(before + 1))
})
