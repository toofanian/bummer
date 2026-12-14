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
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible()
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
export async function editDemoState(page, mutate) {
  // Any write makes the demo backend save its state to localStorage.
  await page.evaluate(() => fetch('http://127.0.0.1:8000/playback/volume', {
    method: 'PUT', body: JSON.stringify({ volume_percent: 62 }),
  }))
  const raw = await page.evaluate(key => localStorage.getItem(key), DEMO_STORAGE_KEY)
  const state = JSON.parse(raw)
  mutate(state)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DEMO_STORAGE_KEY, JSON.stringify(state)])
  await page.reload()
  await expect(page.locator('[data-demo-badge]')).toBeVisible()
}

export async function demoState(page) {
  return JSON.parse(await page.evaluate(key => localStorage.getItem(key), DEMO_STORAGE_KEY))
}
