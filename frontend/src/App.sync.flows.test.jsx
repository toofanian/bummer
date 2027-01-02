// Library loading and Spotify sync, end to end through the real App and the
// demo backend: paging, the cache, warm vs cold start failures, re-auth and
// rate limiting.
import { configure, render, screen, waitFor, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'
import { resetSpotifyRateLimit } from './api'

const demo = vi.hoisted(() => ({ backend: null }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'

// Each test drives the whole App. On a busy CI runner one can take several
// seconds, so give them room instead of failing at the 5 s / 1 s defaults.
vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

const CACHE_KEY = 'bsi_albums_cache'
let harness

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  resetSpotifyRateLimit()
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
  resetSpotifyRateLimit()
})

const state = () => demo.backend.state

async function openLibrary() {
  const user = userEvent.setup()
  await user.click((await screen.findAllByRole('button', { name: 'Library' }, { timeout: 3000 }))[0])
  return user
}

// Every Library row is rendered in jsdom (no layout, so no virtualization).
const albumCount = async () => {
  await screen.findByRole('tab', { name: 'Albums' }, { timeout: 3000 })
  return document.querySelectorAll('[data-testid^="library-row-"]').length
}

describe('library sync', () => {
  it('pages through the whole library and commits it in one write', async () => {
    const total = state().albums.length
    render(<App />)
    await waitFor(() => expect(harness.callsTo('POST', '/library/sync-complete')).toHaveLength(1), { timeout: 3000 })
    const pages = harness.callsTo('POST', '/library/sync').map(c => c.body.offset)
    expect(pages).toEqual([0, 50, 100].filter(o => o < total))
    expect(harness.callsTo('POST', '/library/sync-complete')[0].body.albums).toHaveLength(total)
  })

  it('reads a library too big for /startup in pages (#544)', async () => {
    demo.backend.limits.startupMaxAlbums = 3
    render(<App />)
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length))
    // Read before the sync started, not only by its re-read afterwards.
    const firstSync = harness.calls.findIndex(c => c.path === '/library/sync')
    const firstRead = harness.calls.findIndex(c => c.method === 'GET' && c.path === '/library/albums')
    expect(firstRead).toBeGreaterThan(-1)
    expect(firstRead).toBeLessThan(firstSync)
  })

  it('loads everything it needs on open in one request (#317)', async () => {
    render(<App />)
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length))
    expect(harness.callsTo('GET', '/startup')).toHaveLength(1)
    // A full sync re-reads the committed library afterwards; that's all.
    const firstSync = harness.calls.findIndex(c => c.path === '/library/sync')
    const beforeSync = harness.calls.slice(0, firstSync).map(c => `${c.method} ${c.path}`)
    for (const path of ['/library/albums', '/collections', '/collections/album-index', '/collection-folders', '/folders', '/labels/aliases', '/library/listen-counts']) {
      expect(beforeSync, path).not.toContain(`GET ${path}`)
      if (path !== '/library/albums') expect(harness.callsTo('GET', path), path).toHaveLength(0)
    }
  })

  it('a failed library read on a cold start shows the error with a Retry', async () => {
    harness.fail('GET', '/library/albums', 500, 'down', { times: 1 })
    render(<App />)
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length), { timeout: 3000 })
  })

  it('shows the library and caches it for the next start', async () => {
    render(<App />)
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(CACHE_KEY))?.albums).toHaveLength(state().albums.length))
  })

  it('warm start shows the cached library at once, before the server answers', async () => {
    const cached = state().albums.slice(0, 3)
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: cached, total: 3, cachedAt: new Date().toISOString() }))
    let release
    const gate = new Promise(r => { release = r })
    const inner = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      if (String(input).includes('/startup')) await gate
      return inner(input, init)
    }
    render(<App />)
    await openLibrary()
    expect(await albumCount()).toBe(3)
    await act(async () => { release() })
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length))
  })

  // #532: the album list is the biggest thing the server reads and sends.
  it('remembers which server copy of the library it cached', async () => {
    render(<App />)
    await openLibrary()
    await waitFor(() => expect(JSON.parse(localStorage.getItem(CACHE_KEY))?.syncedAt).toEqual(expect.any(String)))
  })

  it('an unchanged library is not sent again: the cached copy stays', async () => {
    state().spotifyConnected = false // no sync after opening, only /startup
    const cached = state().albums.slice(0, 3)
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: cached, total: 3, cachedAt: new Date().toISOString(), syncedAt: 'S1' }))
    const asked = []
    const inner = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (!url.includes('/startup')) return inner(input, init)
      asked.push(new URL(url, 'http://localhost/').searchParams.get('library_since'))
      const body = await (await inner(input, init)).json()
      body.library = { albums: null, unchanged: true, last_synced: 'S1' }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    render(<App />)
    await openLibrary()
    await waitFor(() => expect(asked).toEqual(['S1']))
    await waitFor(async () => expect(await albumCount()).toBe(3))
    expect(screen.queryByText(/couldn't load/i)).toBeNull()
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)).syncedAt).toBe('S1')
  })

  it('a cold start asks for the whole library', async () => {
    const asked = []
    const inner = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      if (String(input).includes('/startup')) asked.push(String(input))
      return inner(input, init)
    }
    render(<App />)
    await openLibrary()
    await waitFor(() => expect(asked.length).toBeGreaterThan(0))
    expect(asked[0]).not.toContain('library_since')
  })

  it('a failed sync keeps the cached library on screen, with no error', async () => {
    const cached = state().albums.slice(0, 5)
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: cached, total: 5, cachedAt: new Date().toISOString() }))
    harness.fail('POST', '/library/sync', 500)
    harness.fail('GET', '/library/albums', 500, { detail: 'down' })
    render(<App />)
    await openLibrary()
    expect(await albumCount()).toBe(5)
    await waitFor(() => expect(harness.callsTo('GET', '/startup').length).toBeGreaterThan(0))
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument()
  })

  it('a failed first sync shows the error with a Retry that recovers', async () => {
    harness.fail('POST', '/library/sync', 500, 'boom', { times: 1 })
    harness.fail('GET', '/library/albums', 200, { albums: [], total: 0 }, { times: 1 })
    render(<App />)
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length), { timeout: 3000 })
  })

  it('collections and folders failing to load does not break the library', async () => {
    harness.fail('GET', '/collections', 500)
    harness.fail('GET', '/folders', 'network')
    harness.fail('GET', '/collections/album-index', 500)
    render(<App />)
    await openLibrary()
    await waitFor(async () => expect(await albumCount()).toBe(state().albums.length))
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument()
  })

  it('shows listen counts from the server', async () => {
    render(<App />)
    const user = await openLibrary()
    await user.type(screen.getByPlaceholderText('Search…'), 'Kōyō')
    const album = state().albums.find(a => a.name === 'Kōyō')
    const expected = state().playHistory.filter(p => p.album_id === album.service_id).length
    const row = await screen.findByTestId(`library-row-${album.service_id}`, {}, { timeout: 3000 })
    await waitFor(() => expect(within(row).getByTestId('album-plays')).toHaveTextContent(String(expected)))
  })
})

describe('Spotify connection problems', () => {
  it('a dead Spotify token sends the user back to connect Spotify', async () => {
    localStorage.setItem('spotify_access_token', 'stale')
    harness.fail('POST', '/library/sync', 401, { code: 'spotify_reauth_required', detail: 'reconnect' })
    render(<App />)
    await waitFor(() => expect(localStorage.getItem('spotify_access_token')).toBeNull(), { timeout: 3000 })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Playback bar' })).not.toBeInTheDocument())
  })

  it('a Spotify rate limit shows a calm notice instead of an error', async () => {
    harness.fail('POST', '/library/sync', 503, { code: 'spotify_rate_limited', retry_after: 30, detail: 'slow down' })
    harness.fail('GET', '/library/albums', 200, { albums: [], total: 0 }, { times: 1 })
    render(<App />)
    expect(await screen.findByText(/Spotify is rate-limiting us/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument()
  })
})
