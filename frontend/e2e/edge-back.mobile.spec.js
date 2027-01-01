// Phone swipe from the left edge to go back (#342).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp } from './fixtures'

const tabBar = page => page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
const content = page => page.getByTestId('mobile-content-area')
const albumPage = page => page.getByTestId('album-page')
const albumHeading = page => albumPage(page).getByRole('heading', { name: 'Brass Republic', level: 2 })

async function openAlbum(page) {
  await openApp(page)
  await tabBar(page).getByRole('button', { name: 'Library' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await page.locator('[data-testid^="library-row-"]').filter({ hasText: 'Brass Republic' }).first()
    .getByText('Brass Republic', { exact: true }).tap()
  await expect(albumHeading(page)).toBeVisible()
  // Let the slide-in finish before the next gesture.
  await expect.poll(() => translateX(page)).toBe(0)
}

// The content area's horizontal offset right now.
function translateX(page) {
  return content(page).evaluate(el => Math.round(new DOMMatrix(getComputedStyle(el).transform).m41))
}

// A one-finger drag from x0 to x1 at mid-height, through CDP touch events.
// `ms` spreads the moves out (a slow drag is not a flick).
async function drag(page, x0, x1, { steps = 12, ms = 0, hold = false } = {}) {
  const y = page.viewportSize().height / 2
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y }] })
    if (ms) await page.waitForTimeout(ms / steps)
  }
  const release = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  }
  if (hold) return release
  await release()
  return null
}

test('an album page slides in from the right when it opens (#342)', async ({ page }) => {
  await openApp(page)
  await tabBar(page).getByRole('button', { name: 'Library' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await content(page).evaluate(el => {
    window.__xs = []
    const sample = () => {
      window.__xs.push(new DOMMatrix(getComputedStyle(el).transform).m41)
      if (window.__xs.length < 40) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await page.locator('[data-testid^="library-row-"]').filter({ hasText: 'Brass Republic' }).first()
    .getByText('Brass Republic', { exact: true }).tap()
  await expect(albumHeading(page)).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.__xs.length)).toBe(40)
  expect((await page.evaluate(() => window.__xs)).some(x => x > 50)).toBe(true)
  await expect.poll(() => translateX(page)).toBe(0)
})

test('swiping from the left edge moves the page with the finger and goes back (#342)', async ({ page }) => {
  await openAlbum(page)
  const width = page.viewportSize().width

  const release = await drag(page, 5, width * 0.6, { hold: true })
  // Mid-swipe the page follows the finger, with the Library list underneath.
  const x = await translateX(page)
  expect(x).toBeGreaterThan(width * 0.4)
  expect(x).toBeLessThan(width * 0.7)
  await expect(page.locator('[data-testid^="library-row-"]').filter({ hasText: 'Brass Republic' }).first()).toBeVisible()
  await release()

  await expect(albumPage(page)).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect.poll(() => translateX(page)).toBe(0)
})

test('a short slow edge swipe springs back and stays on the page (#342)', async ({ page }) => {
  await openAlbum(page)
  const width = page.viewportSize().width
  await drag(page, 5, width * 0.2, { ms: 600 })
  await expect.poll(() => translateX(page)).toBe(0)
  await expect(albumHeading(page)).toBeVisible()
})

// A flick needs real speed (over 0.5 px/ms), and CDP touch events here land
// 40-120 ms apart, so this one is dispatched inside the page, 8 ms apart.
// The gap is a spin, not a timer: on a busy CI runner a setTimeout(8) can
// take 50 ms or more, which made the flick too slow to count.
async function flick(page, x0, x1, steps = 4) {
  await page.evaluate(async ([x0, x1, steps]) => {
    const y = innerHeight / 2
    const target = document.elementFromPoint(x0, y)
    const fire = (type, x) => {
      const t = new Touch({ identifier: 1, target, clientX: x, clientY: y })
      const touches = type === 'touchend' ? [] : [t]
      target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [t] }))
    }
    const wait = ms => { const t0 = performance.now(); while (performance.now() - t0 < ms) { /* spin */ } }
    fire('touchstart', x0)
    for (let i = 1; i <= steps; i++) { wait(8); fire('touchmove', x0 + ((x1 - x0) * i) / steps) }
    fire('touchend', x1)
  }, [x0, x1, steps])
}

test('a quick flick from the edge goes back even when short (#342)', async ({ page }) => {
  await openAlbum(page)
  await flick(page, 5, page.viewportSize().width * 0.25)
  await expect(albumPage(page)).toHaveCount(0)
})

test('a sideways swipe that does not start at the edge does not go back (#342)', async ({ page }) => {
  await openAlbum(page)
  const width = page.viewportSize().width
  await drag(page, 80, width * 0.9)
  await page.waitForTimeout(400)
  await expect(albumHeading(page)).toBeVisible()
  expect(await translateX(page)).toBe(0)
})

test('Back slides the page out to the right, then goes back (#342)', async ({ page }) => {
  await openAlbum(page)
  await content(page).evaluate(el => {
    window.__xs = []
    const sample = () => {
      window.__xs.push(new DOMMatrix(getComputedStyle(el).transform).m41)
      if (window.__xs.length < 40) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await page.getByRole('button', { name: 'Back', exact: true }).tap()
  await expect(albumPage(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__xs.length)).toBe(40)
  expect((await page.evaluate(() => window.__xs)).some(x => x > 50)).toBe(true)
  await expect.poll(() => translateX(page)).toBe(0)
})

test('on a tab\'s main screen an edge swipe does nothing (#342)', async ({ page }) => {
  await openApp(page)
  await tabBar(page).getByRole('button', { name: 'Library' }).tap()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  const release = await drag(page, 5, page.viewportSize().width * 0.6, { hold: true })
  expect(await translateX(page)).toBe(0)
  await release()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(tabBar(page).getByRole('button', { name: 'Library' })).toBeVisible()
})

// iPhones have their own edge swipe, which a page can't turn off. Running
// ours too showed two back animations at once (#546), so on iOS the finger
// swipe is left to iOS, which goes back through history.
test.describe('on an iPhone (#546)', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1' })

  test('an edge swipe leaves the page still, for iOS\'s own swipe', async ({ page }) => {
    await openAlbum(page)
    const release = await drag(page, 5, page.viewportSize().width * 0.6, { hold: true })
    expect(await translateX(page)).toBe(0)
    await release()
    await page.waitForTimeout(400)
    await expect(albumHeading(page)).toBeVisible()
  })

  test('going back through history (iOS\'s swipe) shows the list without sliding anything', async ({ page }) => {
    await openAlbum(page)
    await content(page).evaluate(el => {
      window.__xs = []
      const sample = () => {
        window.__xs.push(new DOMMatrix(getComputedStyle(el).transform).m41)
        if (window.__xs.length < 30) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.evaluate(() => history.back())
    await expect(albumPage(page)).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.__xs.length)).toBe(30)
    expect((await page.evaluate(() => window.__xs)).every(x => x === 0)).toBe(true)
  })

  test('the slide-in on open and slide-out on Back still play', async ({ page }) => {
    await openAlbum(page) // waits for the slide-in to settle
    await page.getByRole('button', { name: 'Back', exact: true }).tap()
    await expect(albumPage(page)).toHaveCount(0)
  })
})
