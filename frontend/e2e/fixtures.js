import { test as base, expect } from '@playwright/test'

// Every test opens the app in demo mode and fails if the page throws or logs
// a console error: a blank screen or a crash should never pass quietly.
//
// MusicBrainz is outside the demo (#551: Library search asks it first), and
// often answers 503 "busy": the tests get a quiet empty catalogue instead,
// so they never depend on it and its 503s never reach the console.
function fakeMusicBrainz(url) {
  const path = new URL(url).pathname.replace(/^\/ws\/2\//, '')
  if (/^release-group\/[0-9a-f-]{36}$/.test(path)) return { id: path.split('/')[1], title: '', 'artist-credit': [], releases: [], genres: [], relations: [] }
  if (/^release\/[0-9a-f-]{36}$/.test(path)) return { media: [], 'label-info': [] }
  return { 'release-groups': [], artists: [], labels: [], releases: [] }
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.route('https://musicbrainz.org/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(fakeMusicBrainz(route.request().url())),
    }))
    await page.route('https://coverartarchive.org/**', route => route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'),
    }))
    await provide(page)
  },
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
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
}

// The demo controls are a secret menu: five quick taps on Settings.
export async function openDemoSettings(page) {
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  // Open Settings first: on a cold dev server its first load can take longer
  // than the gap allowed between secret-menu taps.
  await settings.click()
  await expect(page.getByTestId('settings-page')).toBeVisible()
  for (let i = 0; i < 5; i++) await settings.click()
  const section = page.locator('[data-demo-settings]')
  await expect(section.getByRole('button', { name: 'Reset' })).toBeVisible()
  return section
}

export async function openLibrary(page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(albumRows(page).first()).toBeVisible()
}

// Tags and folders live in the Library filter (#263): the desktop sidebar.
export async function openCollections(page) {
  await openLibrary(page)
  await expect(filterTree(page).getByRole('treeitem').first()).toBeVisible()
}

export function filterTree(page) {
  return page.getByRole('tree', { name: 'Tags' })
}

// The filter row of a tag or folder.
export function tagRow(page, name) {
  return filterTree(page).getByRole('treeitem').filter({ has: page.locator('span.truncate', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) })
}

// A tag's menu (Delete tag).
export async function tagMenu(page, name, item) {
  const row = tagRow(page, name)
  await row.hover()
  await row.getByRole('button', { name: `More for ${name}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

export async function newFromFilter(page, kind, name) {
  await page.getByRole('button', { name: 'Add tag or folder' }).click()
  await page.getByRole('menuitem', { name: kind === 'folder' ? 'New folder' : 'New tag' }).click()
  const input = page.getByPlaceholder(kind === 'folder' ? 'New folder name' : 'Search tags')
  await input.fill(name)
  await input.press('Enter')
}

export function playbackBar(page) {
  return page.getByRole('region', { name: 'Playback bar' })
}

// Album rows: the Library list's rows, or a tag's album table rows.
export function albumRows(page) {
  return page.locator('[data-testid^="library-row-"], table tbody tr:has(button[aria-label="Expand"])')
}

export function albumRow(page, title) {
  return albumRows(page).filter({ has: page.getByText(title, { exact: true }) })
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
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible()
}

export async function demoState(page) {
  return JSON.parse(await page.evaluate(key => localStorage.getItem(key), DEMO_STORAGE_KEY))
}

// Click the album's title (the middle of the row can land on an artist
// link, which opens the artist instead) to open its album page, then press
// the page's Play (#208).
export async function playAlbum(page, title) {
  await albumRow(page, title).getByText(title, { exact: true }).first().click()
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
