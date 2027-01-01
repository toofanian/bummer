// Phone swipes on the mini player and the Now Playing cover (#344).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp } from './fixtures'

const miniBar = page => page.getByTestId('mini-playback-bar')
const nowPlaying = page => page.getByRole('dialog', { name: 'Now playing' })
const cover = page => page.getByTestId('now-playing-cover')

// A one-finger drag through CDP touch events, from the centre of `locator`
// by (dx, dy) px in `steps` moves. `hold` keeps the finger down at the end.
async function drag(page, locator, dx, dy, { steps = 10, hold = false } = {}) {
  const box = await locator.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] })
  }
  const release = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  }
  if (hold) return release
  await release()
  return null
}

// The song playing (the bar also holds the next and previous songs' words,
// off to the sides, for the swipe: #492).
async function trackName(page) {
  return (await miniBar(page).getByTestId('mini-text-current').textContent()).trim()
}

// The angle in the cover's transform right now, mid-animation included.
function coverAngle(page) {
  return cover(page).evaluate(el => {
    const m = new DOMMatrix(getComputedStyle(el).transform)
    return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI)
  })
}

test('swiping the mini player left skips to the next track, right goes back (#344)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  const first = await trackName(page)

  await drag(page, miniBar(page), -150, 0)
  await expect.poll(() => trackName(page)).not.toBe(first)
  // A swipe is not a tap: Now Playing stays closed.
  await expect(nowPlaying(page)).toBeHidden()

  await drag(page, miniBar(page), 150, 0)
  await expect.poll(() => trackName(page)).toBe(first)
  await expect(nowPlaying(page)).toBeHidden()
})

test('the words follow a sideways drag, with the next song coming in from the right (#492)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  const strip = miniBar(page).getByTestId('mini-text-strip')
  const next = miniBar(page).getByTestId('mini-text-next')
  await expect(next).not.toBeEmpty()
  const release = await drag(page, miniBar(page), -60, 0, { steps: 12, hold: true })
  const x = await strip.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41)
  expect(x).toBeLessThan(-40)
  // The next song's words are showing, clipped at the text area's edge.
  const nextBox = await next.boundingBox()
  const area = await miniBar(page).getByTestId('mini-text').boundingBox()
  expect(nextBox.x).toBeLessThan(area.x + area.width)
  await release()
})

test('swiping left lands the next song\'s words in place (#492)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  await expect(miniBar(page).getByTestId('mini-text-next')).not.toBeEmpty()
  const upcoming = (await miniBar(page).getByTestId('mini-text-next').textContent()).trim()
  await drag(page, miniBar(page), -150, 0)
  await expect.poll(() => trackName(page)).toBe(upcoming)
  await expect(miniBar(page).getByTestId('mini-text-strip')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
})

test('a short sideways nudge on the mini player does not skip (#344)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  const first = await trackName(page)
  await drag(page, miniBar(page), -30, 0, { steps: 15 })
  await page.waitForTimeout(500)
  expect(await trackName(page)).toBe(first)
})

test('swiping up on the mini player raises Now Playing with the finger and opens it (#344)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  const height = page.viewportSize().height
  const release = await drag(page, miniBar(page), 0, -200, { hold: true })
  // Mid-drag the sheet (still aria-hidden) has risen partway with the finger.
  const peeking = page.getByRole('dialog', { name: 'Now playing', includeHidden: true })
  const top = (await peeking.boundingBox()).y
  expect(top).toBeGreaterThan(height / 3)
  expect(top).toBeLessThan(height - 150)
  await release()
  const sheet = nowPlaying(page)
  await expect(sheet).toBeVisible()
  await expect.poll(async () => (await sheet.boundingBox()).y).toBe(0)
})

test('a short slow drag up on the mini player drops back (#344)', async ({ page }) => {
  await openApp(page)
  await expect(miniBar(page)).toContainText('Atlas (Interlude)')
  await drag(page, miniBar(page), 0, -40, { steps: 20 })
  await page.waitForTimeout(500)
  await expect(nowPlaying(page)).toBeHidden()
})

test('the Now Playing cover tilts a few degrees with the finger, harder the further it goes, and spins a full turn to skip (#344, #413)', async ({ page }) => {
  await openApp(page)
  await miniBar(page).getByText('Atlas (Interlude)').tap()
  await expect(nowPlaying(page)).toBeVisible()
  await expect.poll(async () => (await nowPlaying(page).boundingBox()).y).toBe(0)
  const first = await trackName(page)
  const box = await cover(page).boundingBox()

  // Held halfway, the cover is tilted a little.
  const release = await drag(page, cover(page), -60, 0, { hold: true })
  const halfway = Math.abs(await coverAngle(page))
  expect(halfway).toBeGreaterThan(2)
  expect(halfway).toBeLessThan(15)
  await release()
  // Short of the skip distance: it turns back upright, same track.
  await expect.poll(() => coverAngle(page)).toBe(0)
  expect(await trackName(page)).toBe(first)

  // Past it: tilted further, but still only a few degrees while held; on
  // release the track changes and the cover spins before resting upright.
  const skip = await drag(page, cover(page), -150, 0, { hold: true })
  const far = Math.abs(await coverAngle(page))
  expect(far).toBeGreaterThan(halfway)
  expect(far).toBeLessThan(15)
  await skip()
  await expect.poll(() => trackName(page)).not.toBe(first)
  await expect.poll(() => coverAngle(page)).toBe(0)
  const after = await cover(page).boundingBox()
  expect(Math.round(after.width)).toBe(Math.round(box.width))
  await expect(nowPlaying(page)).toBeVisible()
})

test('Next and Previous in Now Playing spin the cover too (#344)', async ({ page }) => {
  await openApp(page)
  await miniBar(page).getByText('Atlas (Interlude)').tap()
  const sheet = nowPlaying(page)
  await expect(sheet).toBeVisible()
  const first = await trackName(page)
  // Sample the angle while the spin runs.
  await cover(page).evaluate(el => {
    window.__angles = []
    const sample = () => {
      const m = new DOMMatrix(getComputedStyle(el).transform)
      window.__angles.push(Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI))
      if (window.__angles.length < 60) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await sheet.getByRole('button', { name: 'Next track' }).tap()
  await expect.poll(() => trackName(page)).not.toBe(first)
  await expect.poll(() => page.evaluate(() => window.__angles.length)).toBe(60)
  expect((await page.evaluate(() => window.__angles)).some(a => Math.abs(a) > 30)).toBe(true)
  await expect.poll(() => coverAngle(page)).toBe(0)
})
