import { test as base, expect } from '@playwright/test'

// Every test opens the app in demo mode and fails if the page throws or logs
// a console error: a blank screen or a crash should never pass quietly.
export const test = base.extend({
  errors: [async ({ page }, use) => {
    const errors = []
    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`))
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
    })
    await use(errors)
    expect(errors, 'page errors or console errors').toEqual([])
  }, { auto: true }],
})

export { expect }

// Open the app and wait until the demo account and its library are loaded.
export async function openApp(page, path = '/') {
  await page.goto(path)
  await expect(page.locator('[data-demo-badge]')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Bummer', level: 1 })).toBeVisible()
}

export async function openLibrary(page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('tab', { name: /^Albums \([1-9]\d*\)$/ })).toBeVisible()
  await expect(albumRows(page).first()).toBeVisible()
}

export async function openCollections(page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Collections', exact: true }).click()
  await expectCollectionsRoot(page)
}

// The root of the Collections tab has no title bar: the floating controls show
// and there is no breadcrumb (that only appears inside a folder).
export async function expectCollectionsRoot(page) {
  await expect(page.getByTestId('collections-floating-controls')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0)
}

export function playbackBar(page) {
  return page.getByRole('region', { name: 'Playback bar' })
}

// Rows of the desktop album table, excluding the header row.
export function albumRows(page) {
  return page.locator('table tbody tr').filter({ has: page.getByRole('button', { name: 'Expand' }) })
}

export function albumRow(page, title) {
  return albumRows(page).filter({ has: page.getByRole('cell', { name: title, exact: true }) })
}

const DEMO_STORAGE_KEY = 'bummer_demo_state_v2'

// Change the demo backend's saved state, then reload so the app starts from
// it. Used to set up states the seed doesn't have (e.g. no active device).
// The edited state is written by an init script before the app's code runs
// on the reload, so a request still in flight in the old page can't
// overwrite it.
export async function editDemoState(page, mutate) {
  // Any write makes the demo backend save its state to localStorage.
  await page.evaluate(() => fetch('http://127.0.0.1:8000/playback/volume', {
    method: 'PUT', body: JSON.stringify({ volume_percent: 62 }),
  }))
  const state = await demoState(page)
  mutate(state)
  await page.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('e2e_state_written')) return
    sessionStorage.setItem('e2e_state_written', '1')
    localStorage.setItem(key, value)
  }, [DEMO_STORAGE_KEY, JSON.stringify(state)])
  await page.reload()
  await expect(page.locator('[data-demo-badge]')).toBeVisible()
}

export async function demoState(page) {
  return JSON.parse(await page.evaluate(key => localStorage.getItem(key), DEMO_STORAGE_KEY))
}

// Click the album's title cell (the middle of the row can land on an artist
// button, which opens the artist instead) to open its album page, then press
// the page's Play (#208).
export async function playAlbum(page, title) {
  await albumRow(page, title).getByRole('cell', { name: title, exact: true }).last().click()
  await albumPage(page).getByRole('button', { name: 'Play', exact: true }).click()
}

export function albumPage(page) {
  return page.getByTestId('album-page')
}

// Wait until the demo backend has saved a change. The UI updates
// optimistically, before the (simulated) request finishes, so reload only
// after this.
export async function waitForSaved(page, predicate) {
  await expect.poll(async () => {
    const raw = await page.evaluate(key => localStorage.getItem(key), DEMO_STORAGE_KEY)
    return raw ? predicate(JSON.parse(raw)) : false
  }).toBe(true)
}
