// Library and Home features from Dec 2026, end to end through the real App
// and the demo backend: label logos (#277, #294), Organize by Albums on
// Artists and Labels (#296), phone search in the Library row (#292), tab
// screens kept built (#295) and Home's tab order (#303).
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'

const demo = vi.hoisted(() => ({ backend: null }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

let harness
const realMatchMedia = window.matchMedia

function usePhone() {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches: query.includes('max-width'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  window.matchMedia = realMatchMedia
  vi.restoreAllMocks()
  localStorage.clear()
})

// Button queries over the whole App walk every row of every mounted tab and
// take seconds each on a CI runner (#340), so look only in the part of the
// page under test: the tab bar (side rail on desktop, bottom bar on the
// phone), the Library's view tabs, and the phone Library's bar below them.
const nav = () => within(document.querySelector('nav'))
const libraryTabs = () => within(document.querySelector('[role="tablist"][aria-label="Library view"]'))
const libraryBar = () => within(document.querySelector('[role="tablist"][aria-label="Library view"]').nextElementSibling)

async function goTo(name) {
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull(), { timeout: 3000 })
  await user.click(nav().getByRole('button', { name }))
  return user
}

async function openLibraryTab(tab) {
  const user = await goTo('Library')
  await waitFor(() => expect(document.querySelector('[role="tablist"][aria-label="Library view"]')).not.toBeNull())
  await user.click(libraryTabs().getByRole('tab', { name: tab }))
  await libraryTabs().findByRole('tab', { name: tab, selected: true })
  return user
}

const rowCounts = kind => Array.from(document.querySelectorAll(`[data-testid^="${kind}-row-"]`)).map(row => ({
  name: row.dataset.testid.replace(`${kind}-row-`, ''),
  count: Number(row.querySelector('[data-testid="group-albums"]').getAttribute('aria-label').match(/(\d+)(?: of \d+)? albums?$/)[1]),
}))

function expectMostAlbumsFirst(rows) {
  const counts = rows.map(r => r.count)
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].count === rows[i - 1].count) {
      expect(rows[i - 1].name.localeCompare(rows[i].name, undefined, { sensitivity: 'base' })).toBeLessThanOrEqual(0)
    }
  }
}

describe('label logos', () => {
  it('asks for logos once and shows them on Labels rows; labels without one keep covers', async () => {
    render(<App />)
    await openLibraryTab('Labels')
    const copperleaf = await screen.findByTestId('label-row-Copperleaf')
    await within(copperleaf).findByTestId('label-logo')
    expect(within(screen.getByTestId('label-row-Blue Lantern')).queryByTestId('label-logo')).toBeNull()

    const lookups = harness.callsTo('POST', '/library/label-logos')
    expect(lookups.length).toBeGreaterThan(0)
    const asked = lookups.flatMap(c => c.body.labels.map(l => l.name))
    expect(new Set(asked).size).toBe(asked.length)
  })

  it('on the next open, shows the logos already looked up without asking again (#425)', async () => {
    const first = render(<App />)
    await openLibraryTab('Labels')
    await within(await screen.findByTestId('label-row-Copperleaf')).findByTestId('label-logo')
    first.unmount()
    const asked = harness.callsTo('POST', '/library/label-logos').length

    render(<App />)
    await openLibraryTab('Labels')
    const copperleaf = await screen.findByTestId('label-row-Copperleaf')
    expect(within(copperleaf).getByTestId('label-logo')).toBeInTheDocument()
    expect(screen.queryAllByTestId('label-logo-pending')).toHaveLength(0)
    await new Promise(r => setTimeout(r, 50))
    expect(harness.callsTo('POST', '/library/label-logos')).toHaveLength(asked)
  })

  it('a failed logo lookup leaves the Labels list working, with covers', async () => {
    harness.fail('POST', '/library/label-logos', 500)
    render(<App />)
    await openLibraryTab('Labels')
    const copperleaf = await screen.findByTestId('label-row-Copperleaf')
    await waitFor(() => expect(harness.callsTo('POST', '/library/label-logos').length).toBeGreaterThan(0))
    expect(within(copperleaf).queryByTestId('label-logo')).toBeNull()
    expect(within(copperleaf).getByTestId('group-albums')).toHaveAttribute('aria-label', expect.stringMatching(/albums$/))
    expect(screen.queryByText(/something went wrong/i)).toBeNull()
  })

  it('the label page shows the logo when there is one', async () => {
    render(<App />)
    const user = await openLibraryTab('Labels')
    const copperleaf = await screen.findByTestId('label-row-Copperleaf')
    await within(copperleaf).findByTestId('label-logo')
    await user.click(copperleaf)
    await screen.findByRole('heading', { name: 'Copperleaf', level: 2 })
    expect(screen.getAllByTestId('label-logo').length).toBeGreaterThan(0)
  })
})

describe('Organize by Albums', () => {
  it('sorts Artists by album count, most first, ties A to Z, and remembers it', async () => {
    const { unmount } = render(<App />)
    const user = await openLibraryTab('Artists')
    await user.click(within(screen.getByRole('radiogroup', { name: 'Organize by' })).getByRole('radio', { name: 'Albums' }))
    await waitFor(() => expect(within(screen.getByRole('radiogroup', { name: 'Organize by' })).getByRole('radio', { name: 'Albums' })).toHaveAttribute('aria-checked', 'true'))
    const rows = rowCounts('artist')
    expect(rows.length).toBeGreaterThan(10)
    expectMostAlbumsFirst(rows)
    expect(rows[0].count).toBeGreaterThan(rows.at(-1).count)

    unmount()
    render(<App />)
    await openLibraryTab('Artists')
    expect(within(screen.getByRole('radiogroup', { name: 'Organize by' })).getByRole('radio', { name: 'Albums' })).toHaveAttribute('aria-checked', 'true')
    expect(rowCounts('artist').map(r => r.name)).toEqual(rows.map(r => r.name))
  })

  it('sorts Labels by the albums that pass the filter', async () => {
    render(<App />)
    const user = await goTo('Library')
    const tree = await screen.findByRole('tree', { name: 'Tags' })
    await user.click(within(tree).getByText('Everything I love'))
    await user.click(screen.getByRole('tab', { name: 'Labels' }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'Organize by' })).getByRole('radio', { name: 'Albums' }))
    await waitFor(() => expect(document.querySelector('[data-testid^="label-row-"] [data-testid="group-albums"]').getAttribute('aria-label')).toMatch(/of \d+ albums$/))
    expectMostAlbumsFirst(rowCounts('label'))
  })
})

describe('phone Library search', () => {
  beforeEach(usePhone)

  it('searches the Labels tab by label name, and Escape closes the bar', async () => {
    render(<App />)
    const user = await openLibraryTab('Labels')
    await screen.findByTestId('label-row-Copperleaf')
    const before = document.querySelectorAll('[data-testid^="label-row-"]').length
    await user.click(libraryBar().getByRole('button', { name: 'Search' }))
    const input = screen.getByRole('textbox', { name: 'Search…' })
    expect(input).toHaveFocus()
    await user.type(input, 'copper')
    await waitFor(() => expect(document.querySelectorAll('[data-testid^="label-row-"]')).toHaveLength(1))
    expect(screen.getByTestId('label-row-Copperleaf')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Search…' })).toBeNull()
    await waitFor(() => expect(document.querySelectorAll('[data-testid^="label-row-"]')).toHaveLength(before))
  })

  it('keeps the filter in the bar: a tag picked while searching narrows the results', async () => {
    render(<App />)
    const user = await openLibraryTab('Albums')
    await user.click(libraryBar().getByRole('button', { name: 'Search' }))
    await user.type(screen.getByRole('textbox', { name: 'Search…' }), 'a')
    await user.click(libraryBar().getByRole('button', { name: 'Filter: All albums' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter' })
    await user.click(await within(sheet).findByText('Just one'))
    expect(screen.getByRole('textbox', { name: 'Search…' })).toHaveValue('a')
    expect(libraryBar().getByRole('button', { name: 'Filter: Just one' })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('[data-testid^="library-row-"]')).toHaveLength(1))
  })
})

describe('tabs and Home', () => {
  it('desktop Home shows its columns as Added, Played, Related, Lost', async () => {
    render(<App />)
    const headings = await Promise.all(['Recently Added', 'Recently Played', 'Related', 'Lost'].map(n => screen.findByText(n, { exact: true })))
    for (let i = 1; i < headings.length; i++) {
      expect(headings[i - 1].compareDocumentPosition(headings[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('phone Home opens on Added, tabs in order, and keeps the picked tab after a trip to the Library', async () => {
    usePhone()
    render(<App />)
    const tabs = await screen.findAllByRole('tab', { name: /^(Added|Played|Related|Lost)$/ })
    expect(tabs.map(t => t.textContent.trim())).toEqual(['Added', 'Played', 'Related', 'Lost'])
    expect(screen.getByRole('tab', { name: 'Added' })).toHaveAttribute('aria-selected', 'true')

    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Lost' }))
    expect(screen.getByRole('tab', { name: 'Lost' })).toHaveAttribute('aria-selected', 'true')
    await goTo('Library')
    await screen.findByRole('tab', { name: 'Albums', selected: true })
    await goTo('Home')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Lost' })).toHaveAttribute('aria-selected', 'true'))
  })

  it('the Library screen is the same element after a trip to Home, and Home does not refetch the library', async () => {
    render(<App />)
    await openLibraryTab('Albums')
    const row = (await screen.findAllByTestId(/^library-row-/))[0]
    const albumsLoads = harness.callsTo('GET', '/library/albums').length
    await goTo('Home')
    await goTo('Library')
    await screen.findByRole('tab', { name: 'Albums', selected: true })
    expect(row.isConnected).toBe(true)
    expect(harness.callsTo('GET', '/library/albums').length).toBe(albumsLoads)
  })
})

describe('albums saved from the catalogue (#397)', () => {
  it('show in the library next to the synced albums', async () => {
    demo.backend.handle('POST', '/library/albums', {
      album: {
        service_id: 'mb:f5093c06-23e3-404f-aeaa-40f72885ee3a',
        name: 'Blue Train',
        artists: [{ id: 'mb:b625448e-bf4a-41c3-a421-72ad46cdb831', name: 'Catalogue Test Artist' }],
        release_date: '1958-01',
        image_url: 'https://coverartarchive.org/release-group/f5093c06-23e3-404f-aeaa-40f72885ee3a/front-500',
        album_type: 'album',
      },
    })
    render(<App />)
    await openLibraryTab('Artists')
    await waitFor(() => expect(rowCounts('artist')).toContainEqual({ name: 'Catalogue Test Artist', count: 1 }))
  })
})

describe('album page: how it is filed (#498)', () => {
  it('names the genres and decade the Library filter puts the album under', async () => {
    const { builtInFilters, filedUnder } = await import('./lib/libraryFilter')
    const { artistGenresFor } = await import('./demo/seed')
    render(<App />)
    const user = await goTo('Library')
    await waitFor(() => expect(harness.callsTo('GET', '/library/artist-genres').length).toBeGreaterThan(0))
    const albums = demo.backend.state.albums
    const builtIn = builtInFilters(albums, artistGenresFor(albums))
    const album = albums.find(a => filedUnder(a, builtIn).genres.length > 0)
    const want = filedUnder(album, builtIn)

    await user.type(screen.getByPlaceholderText('Search…'), album.name)
    await user.click(await screen.findByTestId(`library-row-${album.service_id}`))
    const page = await screen.findByTestId('album-page')
    await waitFor(() => expect(within(page).getByTestId('album-genres')).toHaveTextContent(want.genres.join(', ')))
    expect(within(page).getByTestId('album-decade')).toHaveTextContent(`${want.decade}s`)
  })
})
