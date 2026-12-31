// Failure states (#236): friendly screens, banners and notices instead of
// blank screens and silent rollbacks.
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'

vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({
    session: { access_token: 'test-jwt', user: { id: 'user-123' } },
    loading: false,
    logout: vi.fn(),
  }),
}))

vi.mock('./supabaseClient', () => ({
  default: {
    auth: { signInWithOtp: vi.fn() },
    from: () => ({ select: () => Promise.resolve({ data: [], error: null }) }),
  },
}))

// Quiet retries of the automatic library refresh, sped up (#327).
vi.mock('./librarySync', async (importOriginal) => ({
  ...(await importOriginal()),
  QUIET_RETRY_DELAYS_MS: [20, 20],
}))

import App from './App'
import { resetSpotifyRateLimit } from './api'
import { withStartup } from './test/startupMock'

const CACHE_KEY = 'bsi_albums_cache'
const CACHED_ALBUMS = [
  { service_id: 'abc123', name: 'Cached Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
]
const SYNC_DONE = { albums: [], synced_this_page: 0, spotify_total: 0, next_offset: 0, done: true }
const PLAYING = {
  is_playing: true,
  track: { name: 'Song', album: 'Cached Album', album_service_id: 'abc123', artists: ['Artist'], progress_ms: 1000, duration_ms: 200000 },
  device: { id: 'd1', name: 'Mac', type: 'Computer', volume_percent: 50 },
}

const json = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

// Route table: first matching [test, responder] wins; default is a healthy app.
// An override on /startup answers it whole; overrides on the routes it
// gathers (/library/albums, /collections, ...) answer those parts.
function mockBackend(overrides = []) {
  const route = (url, options = {}) => {
    const method = options.method ?? 'GET'
    for (const [match, respond] of overrides) {
      if (match(url, method)) return respond(url, options)
    }
    if (url.includes('/library/sync-complete')) return json(200, { ok: true })
    if (url.includes('/library/sync')) return json(200, SYNC_DONE)
    if (url.includes('/library/albums')) return json(200, { albums: CACHED_ALBUMS })
    if (url.includes('/collections/album-index')) return json(200, { collections: {} })
    if (url.endsWith('/collections') && method === 'GET') return json(200, [])
    if (url.includes('/playback/state')) return json(200, PLAYING)
    if (url.includes('/folders')) return json(200, [])
    return json(200, {})
  }
  const startup = withStartup(route)
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    if (url.endsWith('/startup') && overrides.some(([match]) => match(url, options.method ?? 'GET'))) {
      return route(url, options)
    }
    return startup(url, options)
  })
}

const is = (part, method) => (url, m) => url.includes(part) && (!method || m === method)
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'))

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  localStorage.setItem('spotify_client_id', 'test-client-id')
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  setOnline(true)
  resetSpotifyRateLimit()
})

describe('cold start failures', () => {
  it('explains a Spotify outage instead of showing a raw error', async () => {
    mockBackend([[is('/startup'), () => json(502, { detail: 'Spotify API error', code: 'spotify_unavailable' })]])
    render(<App />)
    expect(await screen.findByRole('heading', { name: /spotify isn.t responding/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText(/502/)).not.toBeInTheDocument()
  })

  it('Try again reloads and recovers', async () => {
    let fail = true
    mockBackend([[is('/library/albums'), () => (fail ? networkDown() : json(200, { albums: CACHED_ALBUMS }))]])
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument())
  })
})

describe('Spotify connection check', () => {
  beforeEach(() => localStorage.removeItem('spotify_client_id'))

  it('shows a retry screen, not the connect flow, when the backend is unreachable', async () => {
    mockBackend([[is('/auth/spotify-status'), networkDown]])
    render(<App />)
    expect(await screen.findByRole('heading', { name: /can.t reach bummer/i })).toBeInTheDocument()
    expect(screen.queryByText(/choose your music service/i)).not.toBeInTheDocument()
  })

  it('shows a retry screen on a server error too', async () => {
    mockBackend([[is('/auth/spotify-status'), () => json(500, { code: 'server_error' })]])
    render(<App />)
    expect(await screen.findByRole('heading', { name: /our end/i })).toBeInTheDocument()
  })

  it('retries the check', async () => {
    let down = true
    mockBackend([[is('/auth/spotify-status'), () => (down ? networkDown() : json(200, { has_credentials: false }))]])
    render(<App />)
    const retry = await screen.findByRole('button', { name: 'Try again' })
    down = false
    await userEvent.click(retry)
    // No service connected (#397): straight into the app.
    expect((await screen.findAllByText('Connect a streaming service to play')).length).toBeGreaterThan(0)
  })
})

describe('warm start failures', () => {
  beforeEach(() => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: CACHED_ALBUMS, total: 1, cachedAt: new Date().toISOString() }))
  })

  const syncCalls = () => global.fetch.mock.calls.filter(([u, o]) => u.endsWith('/library/sync') && o?.method === 'POST').length
  const pause = ms => new Promise(r => setTimeout(r, ms))

  // The refresh on open is automatic: the user didn't ask for it, so a
  // failure says nothing and keeps the saved library (#327).
  it('keeps the saved library and says nothing when the automatic refresh fails', async () => {
    mockBackend([[is('/library/sync', 'POST'), () => json(500, { code: 'server_error' })]])
    render(<App />)
    await waitFor(() => expect(syncCalls()).toBeGreaterThan(0))
    await pause(100)
    expect(screen.queryByText(/couldn.t refresh your library/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Cached Album').length).toBeGreaterThan(0)
  })

  it('retries a failed automatic refresh quietly, a few times', async () => {
    mockBackend([[is('/library/sync', 'POST'), () => json(500, { code: 'server_error' })]])
    render(<App />)
    // First try plus the two quiet retries, then it stops.
    await waitFor(() => expect(syncCalls()).toBe(3))
    await pause(100)
    expect(syncCalls()).toBe(3)
  })

  it('recovers on a quiet retry', async () => {
    let fail = true
    mockBackend([[is('/library/sync', 'POST'), () => {
      if (fail) { fail = false; return networkDown() }
      return json(200, SYNC_DONE)
    }]])
    render(<App />)
    await waitFor(() => expect(syncCalls()).toBe(2))
    await pause(100)
    expect(syncCalls()).toBe(2)
    expect(screen.queryByText(/couldn.t refresh your library/i)).not.toBeInTheDocument()
  })

  it('does not put up the Spotify banner for the automatic refresh', async () => {
    mockBackend([[is('/library/sync', 'POST'), () => json(502, { code: 'spotify_unavailable' })]])
    render(<App />)
    await waitFor(() => expect(syncCalls()).toBe(3))
    await pause(50)
    expect(screen.queryByText(/spotify isn.t responding/i)).not.toBeInTheDocument()
  })

  describe('a refresh the user asked for', () => {
    // Tags failed to load on open; their Retry reloads, which the user did.
    const tagsDown = [(u, m) => u.endsWith('/collections') && m === 'GET', () => json(503, { code: 'database_unavailable' })]

    async function clickTagsRetry() {
      await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
      await screen.findByText(/couldn.t load your tags/i)
      await pause(100) // let the quiet retries finish
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    }

    it('says so when it fails, with a retry', async () => {
      mockBackend([tagsDown, [is('/library/sync', 'POST'), () => json(500, { code: 'server_error' })]])
      render(<App />)
      await clickTagsRetry()
      expect(await screen.findByText(/couldn.t refresh your library/i)).toBeInTheDocument()
    })

    it('shows the Spotify banner when Spotify is down', async () => {
      mockBackend([tagsDown, [is('/library/sync', 'POST'), () => json(502, { code: 'spotify_unavailable' })]])
      render(<App />)
      await clickTagsRetry()
      expect(await screen.findByText(/spotify isn.t responding\. your library is safe/i)).toBeInTheDocument()
    })
  })
})

describe('offline', () => {
  beforeEach(() => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: CACHED_ALBUMS, total: 1, cachedAt: new Date().toISOString() }))
  })

  it('shows a banner while offline and re-syncs when back online', async () => {
    mockBackend()
    render(<App />)
    const syncCalls = () => global.fetch.mock.calls.filter(([u, o]) => u.endsWith('/library/sync') && o?.method === 'POST').length
    await waitFor(() => expect(syncCalls()).toBeGreaterThan(0))
    act(() => { setOnline(false); window.dispatchEvent(new Event('offline')) })
    expect(screen.getByText(/you.re offline/i)).toBeInTheDocument()

    const syncsBefore = syncCalls()
    act(() => { setOnline(true); window.dispatchEvent(new Event('online')) })
    expect(screen.queryByText(/you.re offline/i)).not.toBeInTheDocument()
    await waitFor(() => expect(syncCalls()).toBeGreaterThan(syncsBefore))
  })

  it('does not nag about the failed refresh while offline', async () => {
    setOnline(false)
    mockBackend([[() => true, networkDown]])
    render(<App />)
    expect(await screen.findByText(/you.re offline/i)).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByText(/couldn.t refresh your library/i)).not.toBeInTheDocument()
  })
})

describe('failed saves are reported', () => {
  beforeEach(() => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: CACHED_ALBUMS, total: 1, cachedAt: new Date().toISOString() }))
  })

  it('says so when creating a collection fails', async () => {
    mockBackend([[is('/collections', 'POST'), () => json(500, { code: 'server_error' })]])
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Add tag or folder' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New tag' }))
    await userEvent.type(screen.getByPlaceholderText('Search tags'), 'Road trip{Enter}')
    expect(await screen.findByText(/couldn.t create .road trip./i)).toBeInTheDocument()
  })

  it('says the tags failed to load, not "No tags yet", when collections fail to load', async () => {
    mockBackend([[(u, m) => u.endsWith('/collections') && m === 'GET', () => json(503, { code: 'database_unavailable' })]])
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText(/couldn.t load your tags/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText(/no tags yet/i)).not.toBeInTheDocument()
  })
})

describe('playback control failures', () => {
  it('reports a pause that did not happen', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ albums: CACHED_ALBUMS, total: 1, cachedAt: new Date().toISOString() }))
    mockBackend([[is('/playback/pause'), networkDown]])
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(await screen.findByText(/couldn.t reach spotify/i)).toBeInTheDocument()
  })
})
