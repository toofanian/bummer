// Tab screens stay mounted (#295, #300) and Home's column order (#303, #304).
import { test, expect, openApp, openLibrary, albumRows } from './fixtures'

const nav = (page, name) => page.getByRole('button', { name, exact: true }).click()

// The scrolling box around the first element that matches `selector`.
function scroller(page, selector) {
  return page.locator(selector).first().evaluateHandle(el => {
    let node = el.parentElement
    while (node && !(node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement
    return node
  })
}

// Record every "Loading..." line that shows up from now on, however briefly.
async function watchForLoading(page) {
  await page.evaluate(() => {
    window.__e2eLoading = []
    const seen = node => {
      const text = node.nodeType === Node.TEXT_NODE ? node.textContent : node.textContent ?? ''
      if (/Loading/.test(text)) window.__e2eLoading.push(text.trim().slice(0, 60))
    }
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'characterData') seen(r.target)
        for (const n of r.addedNodes) seen(n)
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  return () => page.evaluate(() => window.__e2eLoading)
}

test('Library is not rebuilt after a trip to Home: same screen, same scroll position', async ({ page }) => {
  await openLibrary(page)
  const box = await scroller(page, '[data-testid^="library-row-"]')
  await box.evaluate(el => { el.scrollTop = 400; el.dataset.e2eKept = 'yes' })
  const scrolled = await box.evaluate(el => el.scrollTop)
  expect(scrolled).toBeGreaterThan(0)

  await nav(page, 'Home')
  await expect(page.getByText('Recently Added', { exact: true })).toBeVisible()
  const loading = await watchForLoading(page)
  // The hidden Library is still in the page but out of reach.
  await expect(page.getByRole('tab', { name: 'Albums' })).toBeHidden()

  await nav(page, 'Library')
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  expect(await loading()).toEqual([])
  // The same element, never rebuilt, at the same scroll position.
  expect(await box.evaluate(el => el.isConnected && el.dataset.e2eKept)).toBe('yes')
  expect(await box.evaluate(el => el.scrollTop)).toBe(scrolled)
})

test('Digest opens without a loading line, the first time and after', async ({ page }) => {
  await openApp(page)
  // Every tab is built hidden once the app is idle.
  await expect(page.getByText('Recently Added', { exact: true })).toBeVisible()
  await page.waitForTimeout(1500)
  const loading = await watchForLoading(page)
  await nav(page, 'Digest')
  await expect(page.getByRole('tab', { name: 'Changes' }).or(page.getByText('Library Changes', { exact: true })).first()).toBeVisible()
  await nav(page, 'Home')
  await nav(page, 'Digest')
  await page.waitForTimeout(500)
  expect(await loading()).toEqual([])
})

// Kept from before #295: leaving the Library clears its search, closes any
// album, artist or label page and goes back to Albums.
test('leaving the Library still resets it to Albums, with no search and no page open', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await expect(albumRows(page)).toHaveCount(1)
  await albumRows(page).getByText('Brass Republic', { exact: true }).click()
  await expect(page.getByTestId('album-page')).toBeVisible()
  await nav(page, 'Home')
  await expect(page.getByTestId('album-page')).toHaveCount(0)
  await nav(page, 'Library')
  await expect(page.getByRole('textbox', { name: 'Search…' })).toHaveValue('')
  expect(await albumRows(page).count()).toBeGreaterThan(20)

  await page.getByRole('tab', { name: 'Labels' }).click()
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toBeVisible()
  await nav(page, 'Digest')
  await nav(page, 'Library')
  await expect(page.getByRole('heading', { name: 'Blue Lantern', level: 2 })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
})

test('Home columns run Added, Played, Related, Lost from left to right', async ({ page }) => {
  await openApp(page)
  const names = ['Recently Added', 'Recently Played', 'Related', 'Lost']
  const xs = []
  for (const name of names) {
    const heading = page.getByText(name, { exact: true })
    await expect(heading).toBeVisible()
    xs.push((await heading.boundingBox()).x)
  }
  expect(xs).toEqual([...xs].sort((a, b) => a - b))
})
