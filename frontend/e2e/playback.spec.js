import { test, expect, openApp, openLibrary, playbackBar, albumRow, editDemoState, playAlbum, albumPage } from './fixtures'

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
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  // Still paused after the next state poll (every 5 s while playing).
  await page.waitForTimeout(5500)
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await bar.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('the progress bar moves on its own between playback polls (#317)', async ({ page }) => {
  await openApp(page)
  const slider = playbackBar(page).getByRole('slider', { name: 'Track progress' })
  await expect(slider).toBeVisible()
  const at = async () => Number(await slider.getAttribute('aria-valuenow'))
  const start = await at()
  // Polls are 5 s apart while playing; the bar still advances every second.
  await expect.poll(at, { timeout: 2500 }).toBeGreaterThanOrEqual(start + 1000)
})

test('next and previous track', async ({ page }) => {
  await openApp(page)
  const bar = playbackBar(page)
  const nowPlaying = bar.getByRole('button', { name: 'Go to now playing album' })
  await expect(nowPlaying).toContainText('Atlas (Interlude)')

  await bar.getByRole('button', { name: 'Next track' }).click()
  await expect(nowPlaying).not.toContainText('Atlas (Interlude)')

  await bar.getByRole('button', { name: 'Previous track' }).click()
  await expect(nowPlaying).toContainText('Atlas (Interlude)')
})

test('Play on an album page plays it from the first track', async ({ page }) => {
  await openLibrary(page)
  await playAlbum(page, 'Brass Republic')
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
  await albumRow(page, 'Brass Republic').getByText('Brass Republic', { exact: true }).first().click()
  const second = albumPage(page).getByRole('listitem').nth(1)
  await expect(second).toBeVisible()
  await second.click()
  await expect(playbackBar(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(playbackBar(page)).toContainText('Kwame Asante Big Band')
})

test('the now-playing album link opens that album\'s page', async ({ page }) => {
  await openApp(page)
  await playbackBar(page).getByRole('button', { name: 'Go to now playing album' }).click()
  await expect(page.getByTestId('album-page')).toBeVisible()
  await expect(page.getByTestId('album-page').locator('li[aria-current="true"]')).toHaveCount(1)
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
  await playAlbum(page, 'Brass Republic')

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

test('pressing Play is not a listen; three tracks in a row are (#419)', async ({ page }) => {
  await page.clock.install()
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  const listens = () => albumRow(page, 'Brass Republic').getByTestId('album-plays')
  const before = Number(await listens().innerText())
  await playAlbum(page, 'Brass Republic')
  await expect(playbackBar(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.clock.runFor(5000)
  await expect(listens()).toHaveText(String(before))
  // Let the album play on through its first tracks.
  await page.clock.runFor(30 * 60_000)
  await expect(listens()).toHaveText(String(before + 1))
})
