import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach } from 'vitest'

vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({
    session: { access_token: 'test-jwt', user: { id: 'user-123' } },
    loading: false,
    logout: vi.fn(),
  }),
}))

vi.mock('./supabaseClient', () => ({
  default: { auth: { signInWithOtp: vi.fn() } }
}))

import App from './App'

// Suppress React act() warnings for async state updates in these tests
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Ensure tests don't hit onboarding gate
  localStorage.setItem('spotify_client_id', 'test-client-id')
})

afterEach(() => {
  console.error.mockRestore()
  vi.restoreAllMocks()
  localStorage.removeItem('spotify_client_id')
})

const CACHE_KEY = 'bsi_albums_cache'

const CACHED_ALBUMS = [
  { service_id: 'abc123', name: 'Cached Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' }
]

function seedLocalStorageCache(albums = CACHED_ALBUMS) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({ albums, total: albums.length, cachedAt: new Date().toISOString() }))
}

function clearLocalStorageCache() {
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem('library_view')
}

// Default successful responses for library + collections
const LIBRARY_OK = { albums: [], total: 0, last_synced: null }
const COLLECTIONS_OK = []
const HOME_OK = { recently_played: [], rediscover: [], recommended: [] }

// Default /library/sync response — empty library, done immediately.
// Individual tests can override with their own sync page sequences.
const SYNC_DONE = {
  albums: [],
  synced_this_page: 0,
  spotify_total: 0,
  next_offset: 0,
  done: true,
}

function setupSuccessfulFetch() {
  // library/albums → empty
  // library/sync → done immediately
  // library/sync-complete → ok
  // collections → empty list
  // home → empty sections
  global.fetch = vi.fn().mockImplementation((url, options) => {
    if (url.includes('/library/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
    }
    if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
    }
    if (url.includes('/library/albums') && !url.includes('/tracks')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
    }
    if (url.includes('/collections')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
    }
    if (url.includes('/home')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
  })
}

describe('App — onboarding auth gate', () => {
  beforeEach(() => {
    // Override the default beforeEach that seeds spotify_client_id — these
    // tests need the gate active.
    localStorage.removeItem('spotify_client_id')
  })

  it('auto-reconnects returning users — calls /auth/spotify-status and persists client_id', async () => {
    // We assert the reconnect by observing: (a) spotify-status was hit,
    // (b) client_id was hydrated into localStorage, (c) after hydration the
    // OnboardingWizard is NOT shown. initiateLogin itself is window.location
    // and can't be asserted directly without mocking the hook module, so we
    // verify its observable side effects.
    let statusCalled = false
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/auth/spotify-status')) {
        statusCalled = true
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ has_credentials: true, client_id: 'saved-cid' }),
        })
      }
      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    // Stub crypto.subtle so initiateLogin doesn't throw in jsdom
    if (!window.crypto?.subtle) {
      Object.defineProperty(window, 'crypto', {
        value: {
          getRandomValues: (arr) => arr,
          subtle: { digest: async () => new ArrayBuffer(32) },
        },
        configurable: true,
      })
    }
    // jsdom's window.location.assign is read-only; redefine as a stub.
    const origLocation = window.location
    delete window.location
    window.location = { ...origLocation, assign: vi.fn(), pathname: '/' }

    render(<App />)
    await waitFor(() => expect(localStorage.getItem('spotify_client_id')).toBe('saved-cid'))
    expect(statusCalled).toBe(true)
    // OnboardingWizard must NOT be rendered
    expect(screen.queryByRole('heading', { name: /connect spotify/i })).not.toBeInTheDocument()

    window.location = origLocation
  })

  it('shows OnboardingWizard when backend reports no credentials', async () => {
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/auth/spotify-status')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ has_credentials: false, client_id: null }),
        })
      }
      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)
    await waitFor(() =>
      expect(screen.getByText(/choose your music service/i)).toBeInTheDocument(),
    )
    expect(localStorage.getItem('spotify_client_id')).toBeNull()
  })

  it('offers a retry, not the OnboardingWizard, when spotify-status fetch fails (#236)', async () => {
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/auth/spotify-status')) {
        return Promise.reject(new Error('network down'))
      }
      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument(),
    )
    expect(screen.queryByText(/choose your music service/i)).not.toBeInTheDocument()
  })
})

describe('App — Spotify sign-in error from the preview proxy (#239)', () => {
  it('shows the wizard with the error instead of the library', async () => {
    window.history.replaceState({}, '', '/?spotify_error=access_denied')
    localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: '0123456789abcdef0123456789abcdef', updatedAt: Date.now() }))
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) })
    render(<App />)
    expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/you cancelled/i)
    localStorage.removeItem('bummer_onboarding')
    window.history.replaceState({}, '', '/')
  })
})

describe('App — Spotify re-auth', () => {
  afterEach(() => {
    localStorage.removeItem('spotify_access_token')
    localStorage.removeItem('spotify_expires_at')
  })

  it('routes into the Spotify connect flow on spotify_reauth_required', async () => {
    localStorage.setItem('spotify_access_token', 'stale-token')
    localStorage.setItem('spotify_expires_at', String(Date.now() + 3600_000))
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/spotify-status')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ has_credentials: false, client_id: null }),
        })
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ detail: 'expired', code: 'spotify_reauth_required' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
    })

    render(<App />)
    // One-tap reconnect with the Client ID the user already set up (#239).
    expect(await screen.findByRole('button', { name: /^reconnect spotify$/i })).toBeInTheDocument()
    expect(screen.getByText(/spotify connection expired/i)).toBeInTheDocument()
    expect(localStorage.getItem('spotify_access_token')).toBeNull()
  })

  it('does not show the connect flow for an ordinary failed request', async () => {
    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: 'boom' }), { status: 500 }),
      ),
    )

    render(<App />)
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.queryByText(/spotify connection expired/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /connect spotify/i })).not.toBeInTheDocument()
  })
})

// Loading progress messages tests removed — full-screen loading messages
// no longer exist after cold start refactor (issue #26)

describe('App — load failure handling', () => {
  // ----------------------------------------------------------------
  // 1. When initial fetch fails, error screen shows a Retry button
  // ----------------------------------------------------------------
  it('shows an error message and a Retry button when the initial fetch fails', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    render(<App />)

    // Wait for the error state to render (friendly copy, not the raw message)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /something went wrong/i })).toBeInTheDocument()
    })

    // A retry button must be present
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  // ----------------------------------------------------------------
  // 2. Clicking Retry re-triggers the data load (succeeds on 2nd call)
  // ----------------------------------------------------------------
  it('clicking Retry re-triggers the data load and clears the error on success', async () => {
    // Track whether library/albums has been called yet — first time fails, after that succeeds
    let libraryCalled = false
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      // playback/state polls from usePlayback — always resolve quietly
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      // library/albums: fail the first time, succeed on retry
      if (url.includes('/library/albums')) {
        if (!libraryCalled) {
          libraryCalled = true
          return Promise.reject(new Error('Network error'))
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Wait for error state — library/albums failed so Retry button appears
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    })

    // Click Try again — this time library/albums succeeds
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))

    // After retry succeeds, the error screen (and its button) should be gone
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    })
  })

  // ----------------------------------------------------------------
  // 3. When a collection album fetch fails, app still loads (partial data)
  // ----------------------------------------------------------------
  it('loads successfully even when a collection album fetch fails', async () => {
    const collections = [
      { id: 'col-1', name: 'Road trip', album_count: 2, updated_at: '2025-01-01T00:00:00Z' },
    ]

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections/col-1/albums')) {
        // This specific fetch fails — should NOT crash the whole app
        return Promise.reject(new Error('Collection fetch failed'))
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(collections) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // The app should still render (no fatal error, error screen should NOT appear)
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
    })

    // The main UI header/nav should be present (app loaded)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^library( syncing)?$/i })).toBeInTheDocument()
    })
  })
})

describe('App — Home nav integration', () => {
  it('Home nav button exists and is active by default', async () => {
    seedLocalStorageCache()
    setupSuccessfulFetch()

    render(<App />)

    const homeButton = await screen.findByRole('button', { name: /home/i })
    expect(homeButton).toBeInTheDocument()
    expect(homeButton.className).toContain('active')

    clearLocalStorageCache()
  })

  it('renders three nav buttons: Home, Library, Collections', async () => {
    seedLocalStorageCache()
    setupSuccessfulFetch()

    render(<App />)

    expect(await screen.findByRole('button', { name: /home/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^library( syncing)?$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /collections/i })).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — localStorage cache + syncing pulse', () => {
  it('renders albums immediately from localStorage cache without showing loading screen', async () => {
    seedLocalStorageCache()
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1, syncing: false }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    expect(screen.queryByText(/syncing your spotify library/i)).not.toBeInTheDocument()
    // Default view is now 'home', switch to Albums to see cached albums
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText('Cached Album')).toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('pulses Library label while background fetch is in progress', async () => {
    seedLocalStorageCache()
    let resolveSync
    global.fetch = vi.fn().mockImplementation((url, options) => {
      // Gate the sync endpoint: keep syncing=true until the test releases it.
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return new Promise(resolve => { resolveSync = resolve })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1, last_synced: null }),
        })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await waitFor(() => {
      const libraryBtn = screen.getByRole('button', { name: /^library$/i })
      expect(libraryBtn.querySelector('.animate-pulse')).toBeInTheDocument()
    })

    // Release the sync call with done=true so the loop terminates.
    resolveSync({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
    await waitFor(() => {
      const libraryBtn = screen.getByRole('button', { name: /^library$/i })
      expect(libraryBtn.querySelector('.animate-pulse')).not.toBeInTheDocument()
    })

    clearLocalStorageCache()
  })

  it('stops pulsing Library label after background fetch completes', async () => {
    seedLocalStorageCache()
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1, syncing: false }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^library$/i }))
    await screen.findByText('Cached Album')
    await waitFor(() => {
      const libraryBtn = screen.getByRole('button', { name: /^library$/i })
      expect(libraryBtn.querySelector('.animate-pulse')).not.toBeInTheDocument()
    })

    clearLocalStorageCache()
  })

  it('does not apply paddingRight on mobile when pane is open', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1 }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const { container } = render(<App />)
    // On mobile, use BottomTabBar to navigate to library
    await userEvent.click(await screen.findByRole('button', { name: /library/i }))
    await screen.findByText('Cached Album')

    // Mobile layout never applies paddingRight (no side panes)
    const appDiv = container.querySelector('.app')
    expect(appDiv.style.paddingRight).toBe('')

    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    clearLocalStorageCache()
  })

  it('does not apply paddingRight on desktop when pane is open (overlay)', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1 }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const { container } = render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await screen.findByText('Cached Album')

    await userEvent.click(screen.getByRole('button', { name: /now playing/i }))

    const appDiv = container.querySelector('.app')
    expect(appDiv.style.paddingRight).toBe('')

    clearLocalStorageCache()
  })

  it('desktop nav shows Library instead of Albums', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    setupSuccessfulFetch()

    render(<App />)

    // Desktop nav should have "Library" button, not "Albums"
    const libraryBtn = await screen.findByRole('button', { name: /^library( syncing)?$/i })
    expect(libraryBtn).toBeInTheDocument()
    // There should be no standalone "Albums" nav button
    const navButtons = screen.getAllByRole('button')
    const albumsOnlyBtn = navButtons.find(b => /^albums/i.test(b.textContent) && !/library/i.test(b.textContent))
    expect(albumsOnlyBtn).toBeUndefined()

    clearLocalStorageCache()
  })

  it('shows LibraryViewToggle when Library tab is active', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    setupSuccessfulFetch()

    render(<App />)

    // Click Library to activate it
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // LibraryViewToggle should render with Albums and Artists tabs
    expect(screen.getByRole('tab', { name: /albums/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /artists/i })).toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('clicking Artists pill shows ArtistsView', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albumsWithArtists = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithArtists)
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }


      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithArtists, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Click Library, then switch to Artists
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(screen.getByRole('tab', { name: /artists/i }))

    // Should show ArtistsView with artist rows
    expect(await screen.findByTestId('artist-row-Test Artist')).toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('clicking Albums pill shows AlbumTable', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }


      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Click Library, switch to Artists, then back to Albums
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(screen.getByRole('tab', { name: /artists/i }))
    await userEvent.click(screen.getByRole('tab', { name: /albums/i }))

    // Should show AlbumTable content
    expect(await screen.findByText('Cached Album')).toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('librarySubView resets to albums when navigating away and back', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albumsWithArtists = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithArtists)
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }


      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithArtists, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Switch to Library, then to Artists sub-view
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(screen.getByRole('tab', { name: /artists/i }))
    expect(await screen.findByTestId('artist-row-Test Artist')).toBeInTheDocument()

    // Navigate away to Collections
    await userEvent.click(screen.getByRole('button', { name: /collections/i }))

    // Navigate back to Library — should reset to Albums (not persist Artists)
    await userEvent.click(screen.getByRole('button', { name: /^library( syncing)?$/i }))
    expect(screen.queryByTestId('artist-row-Test Artist')).not.toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('updates localStorage after background fetch completes', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache()
    const freshAlbums = [
      ...CACHED_ALBUMS,
      { service_id: 'new123', name: 'New Album', artists: ['New Artist'], image_url: null, release_date: '2025', total_tracks: 8, added_at: '2025-01-01T00:00:00Z' }
    ]
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }

      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: freshAlbums, total: 2, syncing: false }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)
    // Switch to Albums view to see album content
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await screen.findByText('New Album')

    const stored = JSON.parse(localStorage.getItem(CACHE_KEY))
    expect(stored.albums).toHaveLength(2)

    clearLocalStorageCache()
  })

  it('library always opens in albums view regardless of localStorage', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albumsWithArtists = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithArtists)
    localStorage.setItem('library_view', 'artists')

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }


      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithArtists, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Navigate to Library — should open in Albums view (localStorage 'artists' is overridden)
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    // Should NOT see artist row — sub-view resets to albums regardless of localStorage
    expect(screen.queryByTestId('artist-row-Test Artist')).not.toBeInTheDocument()

    clearLocalStorageCache()
    localStorage.removeItem('library_view')
  })

  it('Labels sub-view groups albums by record label', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albumsWithLabels = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], label: 'Warp', image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
      { service_id: 'def456', name: 'No Label Album', artists: ['Other'], image_url: null, release_date: '2021', total_tracks: 8, added_at: '2021-02-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithLabels)

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithLabels, total: 2 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    const labelsTab = screen.getByRole('tab', { name: /labels/i })
    expect(labelsTab).toHaveTextContent('Labels (2)')
    await userEvent.click(labelsTab)
    // One-album labels collapse into Singletons by default (#210)
    expect(await screen.findByTestId('label-row-Singletons')).toBeInTheDocument()
    expect(screen.getByTestId('label-row-Unknown')).toBeInTheDocument()
    expect(localStorage.getItem('library_view')).toBe('labels')

    clearLocalStorageCache()
  })

  it('Labels: applies saved aliases, renames via the API and makes a collection', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    localStorage.setItem('bummer.labelsSingletons', 'false')

    const albumsWithLabels = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], label: 'Warp', image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithLabels)

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/labels/aliases')) {
        if (options?.method === 'PUT') return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ aliases: { warp: 'Warp Records' } }) })
      }
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithLabels, total: 1 }) })
      if (url.includes('/albums/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ added: 1, album_count: 1 }) })
      if (url.endsWith('/collections') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'new-col', name: 'Warp Records' }) })
      }
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(screen.getByRole('tab', { name: /labels/i }))
    await userEvent.click(await screen.findByTestId('label-row-Warp Records'))

    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    await waitFor(() => {
      const bulk = global.fetch.mock.calls.find(([u]) => u.includes('/collections/new-col/albums/bulk'))
      expect(bulk).toBeTruthy()
      expect(JSON.parse(bulk[1].body)).toEqual({ service_ids: ['abc123'] })
    })

    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /rename/i }))
    const input = screen.getByRole('textbox', { name: /new label name/i })
    await userEvent.clear(input)
    await userEvent.type(input, 'WARP{Enter}')
    await waitFor(() => {
      const put = global.fetch.mock.calls.find(([u, o]) => u.includes('/labels/aliases/warp') && o?.method === 'PUT')
      expect(put).toBeTruthy()
      expect(JSON.parse(put[1].body)).toEqual({ canonical: 'WARP' })
    })
    expect(screen.getByRole('heading', { name: 'WARP' })).toBeInTheDocument()

    clearLocalStorageCache()
    localStorage.removeItem('library_view')
    localStorage.removeItem('bummer.labelsSingletons')
  })

  it('Artists: artist page makes a collection and uses label aliases', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    localStorage.setItem('bummer.artistPageView', 'label')

    const albumsWithLabels = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], label: 'Warp', image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithLabels)

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/labels/aliases')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ aliases: { warp: 'Warp Records' } }) })
      }
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithLabels, total: 1 }) })
      if (url.includes('/albums/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ added: 1, album_count: 1 }) })
      if (url.endsWith('/collections') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'new-col', name: 'Test Artist' }) })
      }
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(screen.getByRole('tab', { name: /artists/i }))
    await userEvent.click(await screen.findByTestId('artist-row-Test Artist'))

    expect(await screen.findByText('Warp Records')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    await waitFor(() => {
      const bulk = global.fetch.mock.calls.find(([u]) => u.includes('/collections/new-col/albums/bulk'))
      expect(bulk).toBeTruthy()
      expect(JSON.parse(bulk[1].body)).toEqual({ service_ids: ['abc123'] })
    })

    clearLocalStorageCache()
    localStorage.removeItem('library_view')
    localStorage.removeItem('bummer.artistPageView')
  })

  it('writes library_view to localStorage when the sub-view changes', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albumsWithArtists = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albumsWithArtists)

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }


      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: albumsWithArtists, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    // Default should be albums
    expect(localStorage.getItem('library_view')).toBe('albums')

    await userEvent.click(screen.getByRole('tab', { name: /artists/i }))
    expect(localStorage.getItem('library_view')).toBe('artists')

    await userEvent.click(screen.getByRole('tab', { name: /albums/i }))
    expect(localStorage.getItem('library_view')).toBe('albums')

    clearLocalStorageCache()
    localStorage.removeItem('library_view')
  })
})

describe('App — playback state persistence on reload', () => {
  const PLAYING_ALBUMS = [
    { service_id: 'album-1', name: 'Currently Playing Album', artists: ['Artist A'], image_url: null, release_date: '2023', total_tracks: 12, added_at: '2023-01-01T00:00:00Z' },
    { service_id: 'album-2', name: 'Other Album', artists: ['Artist B'], image_url: null, release_date: '2022', total_tracks: 10, added_at: '2022-01-01T00:00:00Z' },
  ]

  const PLAYBACK_STATE_PLAYING = {
    is_playing: true,
    track: { name: 'Track 1', album: 'Currently Playing Album', album_service_id: 'album-1', artists: ['Artist A'] },
    device: { name: 'My Speaker' },
  }

  const PLAYBACK_STATE_STOPPED = {
    is_playing: false,
    track: null,
    device: null,
  }

  function setupFetchWithPlayback(playbackState, albums = PLAYING_ALBUMS) {
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(playbackState) })
      }

      if (url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      }
      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums, total: albums.length }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  }

  it('syncs playingId from Spotify playback state when app loads with active playback', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache(PLAYING_ALBUMS)
    setupFetchWithPlayback(PLAYBACK_STATE_PLAYING)

    render(<App />)

    // Navigate to Library to see album rows
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // The currently playing album row should have the now-playing class,
    // which means playingId was synced from the playback state
    await waitFor(() => {
      const row = document.getElementById('row-album-album-1')
      expect(row).toBeTruthy()
      expect(row.classList.contains('now-playing')).toBe(true)
    })

    clearLocalStorageCache()
  })

  it('does not override explicit user play action with playback sync', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache(PLAYING_ALBUMS)
    setupFetchWithPlayback(PLAYBACK_STATE_PLAYING)

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // Wait for playback sync to set playingId to album-1
    await waitFor(() => {
      const row = document.getElementById('row-album-album-1')
      expect(row).toBeTruthy()
      expect(row.classList.contains('now-playing')).toBe(true)
    })

    // album-2 should NOT be marked as playing
    const album2Row = document.getElementById('row-album-album-2')
    expect(album2Row).toBeTruthy()
    expect(album2Row.classList.contains('now-playing')).toBe(false)

    clearLocalStorageCache()
  })

  it('tapping the now-playing bar opens the album page; Back returns to the list', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache(PLAYING_ALBUMS)
    setupFetchWithPlayback(PLAYBACK_STATE_PLAYING)

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Go to now playing album' }))

    const page = await screen.findByTestId('album-page')
    expect(within(page).getByRole('heading', { name: PLAYING_ALBUMS[0].name })).toBeInTheDocument()

    await userEvent.click(within(page).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    expect(document.getElementById('row-album-album-1')).toBeTruthy()

    clearLocalStorageCache()
  })

  it('resolves now-playing album by service_id when two albums share a name', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const DUPLICATE_NAME_ALBUMS = [
      { service_id: 'frank-iero-parachutes', name: 'Parachutes', artists: ['Frank Iero'], image_url: null, release_date: '2016', total_tracks: 11, added_at: '2016-01-01T00:00:00Z' },
      { service_id: 'coldplay-parachutes', name: 'Parachutes', artists: ['Coldplay'], image_url: null, release_date: '2000', total_tracks: 10, added_at: '2000-01-01T00:00:00Z' },
    ]

    const DUPLICATE_PLAYBACK = {
      is_playing: true,
      track: { name: 'Yellow', album: 'Parachutes', album_service_id: 'coldplay-parachutes', artists: ['Coldplay'] },
      device: { name: 'My Speaker' },
    }

    seedLocalStorageCache(DUPLICATE_NAME_ALBUMS)
    setupFetchWithPlayback(DUPLICATE_PLAYBACK, DUPLICATE_NAME_ALBUMS)

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // Only the Coldplay row should be marked as now-playing, matched via album_service_id
    await waitFor(() => {
      const coldplayRow = document.getElementById('row-album-coldplay-parachutes')
      expect(coldplayRow).toBeTruthy()
      expect(coldplayRow.classList.contains('now-playing')).toBe(true)
    })

    const frankRow = document.getElementById('row-album-frank-iero-parachutes')
    expect(frankRow).toBeTruthy()
    expect(frankRow.classList.contains('now-playing')).toBe(false)

    clearLocalStorageCache()
  })

  it('keeps the now-playing marker with a paused badge when playback is paused (#220)', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache(PLAYING_ALBUMS)
    setupFetchWithPlayback({ ...PLAYBACK_STATE_PLAYING, is_playing: false })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    await waitFor(() => {
      const row = document.getElementById('row-album-album-1')
      expect(row).toBeTruthy()
      expect(row.classList.contains('now-playing')).toBe(true)
      expect(row.querySelector('.now-playing-badge')).toHaveClass('is-paused')
    })
    expect(document.getElementById('row-album-album-2').classList.contains('now-playing')).toBe(false)

    clearLocalStorageCache()
  })

  it('does not sync playingId when playback is stopped', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    seedLocalStorageCache(PLAYING_ALBUMS)
    setupFetchWithPlayback(PLAYBACK_STATE_STOPPED)

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // Wait for albums to render
    await waitFor(() => {
      expect(document.getElementById('row-album-album-1')).toBeTruthy()
    })

    // No album should be marked as playing
    expect(document.querySelector('.now-playing')).toBeFalsy()

    clearLocalStorageCache()
  })
})

describe('App — library sync loop', () => {
  // ----------------------------------------------------------------
  // Plan Task 11: cold-start renders progress counter during multi-page sync
  // ----------------------------------------------------------------
  it('drives a multi-page sync loop on cold start and renders synced albums', async () => {
    clearLocalStorageCache()

    const SYNCED_ALBUM = {
      service_id: 'synced1',
      name: 'Synced Album',
      artists: ['Artist'],
      image_url: null,
      release_date: '2020',
      total_tracks: 10,
      added_at: '2021-01-01T00:00:00Z',
    }

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        const body = JSON.parse(options.body)
        if (body.offset === 0) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              albums: Array.from({ length: 50 }, (_, i) => ({
                service_id: `page1-${i}`, name: `Album ${i}`, artists: ['A'], image_url: null,
                release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z',
              })),
              synced_this_page: 50,
              spotify_total: 51,
              next_offset: 50,
              done: false,
            }),
          })
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            albums: [SYNCED_ALBUM],
            synced_this_page: 1,
            spotify_total: 51,
            next_offset: 51,
            done: true,
          }),
        })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        // Post-sync re-fetch returns the deduped authoritative list
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ albums: [SYNCED_ALBUM], total: 1, last_synced: new Date().toISOString() }),
        })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Switch to Library view — the synced album should eventually appear.
    await userEvent.click(await screen.findByRole('button', { name: /^library$/i }))
    expect(await screen.findByText('Synced Album')).toBeInTheDocument()

    // Verify /library/sync was called exactly twice (two pages)
    const syncCalls = global.fetch.mock.calls.filter(
      c => c[0].includes('/library/sync') && !c[0].includes('/sync-complete') && c[1]?.method === 'POST'
    )
    expect(syncCalls.length).toBe(2)

    // Verify /library/sync-complete was called once with all accumulated albums
    const syncCompleteCalls = global.fetch.mock.calls.filter(
      c => c[0].includes('/library/sync-complete') && c[1]?.method === 'POST'
    )
    expect(syncCompleteCalls.length).toBe(1)
  })

  // ----------------------------------------------------------------
  // Plan Task 12: warm-start renders cached data and runs silent sync
  // ----------------------------------------------------------------
  it('renders cached data immediately on warm start and runs silent sync', async () => {
    const CACHED_ALBUM = {
      service_id: 'cached1',
      name: 'Cached Album',
      artists: ['Artist'],
      image_url: null,
      release_date: '2020',
      total_tracks: 10,
      added_at: '2021-01-01T00:00:00Z',
    }

    seedLocalStorageCache([CACHED_ALBUM])

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            albums: [CACHED_ALBUM],
            synced_this_page: 1,
            spotify_total: 1,
            next_offset: 1,
            done: true,
          }),
        })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            albums: [CACHED_ALBUM],
            total: 1,
            last_synced: '2026-04-09T00:00:00Z',
          }),
        })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Switch to Library and verify cached album is visible
    await userEvent.click(await screen.findByRole('button', { name: /^library$/i }))
    expect(await screen.findByText('Cached Album')).toBeInTheDocument()

    // No cold-start progress message should appear for warm start
    expect(screen.queryByText(/syncing \d+ of \d+/i)).not.toBeInTheDocument()

    // Sync was still called in the background
    await waitFor(() => {
      const syncCalls = global.fetch.mock.calls.filter(
        c => c[0].includes('/library/sync') && !c[0].includes('/sync-complete') && c[1]?.method === 'POST'
      )
      expect(syncCalls.length).toBeGreaterThanOrEqual(1)
    })

    clearLocalStorageCache()
  })

  // ----------------------------------------------------------------
  // Plan Task 13: sync error mid-loop preserves cached data
  // ----------------------------------------------------------------
  it('preserves cached data when sync errors mid-loop', async () => {
    const CACHED_ALBUM = {
      service_id: 'cached1',
      name: 'Still Here',
      artists: ['Artist'],
      image_url: null,
      release_date: '2020',
      total_tracks: 10,
      added_at: '2021-01-01T00:00:00Z',
    }

    seedLocalStorageCache([CACHED_ALBUM])

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        // Sync fails
        return Promise.reject(new Error('Network error'))
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            albums: [CACHED_ALBUM],
            total: 1,
            last_synced: '2026-04-09T00:00:00Z',
          }),
        })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Switch to Library view — cached album should still be visible despite
    // the sync error.
    await userEvent.click(await screen.findByRole('button', { name: /^library$/i }))
    expect(await screen.findByText('Still Here')).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — sync/loading bug fixes', () => {
  const ALBUM_A = { service_id: 'a1', name: 'Album A', artists: ['Art1'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' }
  const ALBUM_B = { service_id: 'b2', name: 'Album B', artists: ['Art2'], image_url: null, release_date: '2021', total_tracks: 8, added_at: '2022-01-01T00:00:00Z' }
  const ALBUM_C = { service_id: 'c3', name: 'Album C', artists: ['Art3'], image_url: null, release_date: '2022', total_tracks: 12, added_at: '2023-01-01T00:00:00Z' }

  // 1. Albums not cleared during sync — old data stays visible while sync pages accumulate
  it('does not clear albums during multi-page sync', async () => {
    // Seed cache so we have a warm start with existing albums
    seedLocalStorageCache([ALBUM_A])

    let syncPage1Resolve
    const syncPage1Promise = new Promise(res => { syncPage1Resolve = res })

    global.fetch = vi.fn().mockImplementation((url, options) => {
      // Sync page 1: returns ALBUM_B, not done yet — blocks until released
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        const body = JSON.parse(options.body)
        if (body.offset === 0) {
          return syncPage1Promise
        }
        // Page 2: returns ALBUM_C, done
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          albums: [ALBUM_C],
          done: true,
          next_offset: 2,
          spotify_total: 3,
          synced_this_page: 1,
        })})
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [ALBUM_A], total: 1, last_synced: null }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Switch to Library to see albums
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))

    // Album A from cache should be visible
    expect(await screen.findByText('Album A')).toBeInTheDocument()

    // Release sync page 1 — albums should NOT be wiped during sync
    syncPage1Resolve({ ok: true, json: () => Promise.resolve({
      albums: [ALBUM_A, ALBUM_B],
      done: false,
      next_offset: 1,
      spotify_total: 3,
      synced_this_page: 2,
    })})

    // Album A must remain visible while sync is in progress (not wiped)
    // Wait a tick for the sync to process
    await waitFor(() => {
      expect(screen.getByText('Album A')).toBeInTheDocument()
    })

    // After full sync completes, all albums should show
    await waitFor(() => {
      expect(screen.getByText('Album A')).toBeInTheDocument()
    })

    clearLocalStorageCache()
  })

  // 2. Collections fetched before sync completes
  it('fetches collections in parallel with sync, not after', async () => {
    seedLocalStorageCache([ALBUM_A])

    const fetchOrder = []
    let syncResolve
    const syncPromise = new Promise(res => { syncResolve = res })

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        fetchOrder.push('sync-complete')
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        fetchOrder.push('sync')
        return syncPromise
      }
      if (url.includes('/collections') && !url.includes('/albums')) {
        fetchOrder.push('collections')
        return Promise.resolve({ ok: true, json: () => Promise.resolve([
          { id: 'col-1', name: 'Test Collection', album_count: 0, updated_at: '2025-01-01T00:00:00Z' },
        ]) })
      }
      if (url.includes('/collections/col-1/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [] }) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [ALBUM_A], total: 1, last_synced: null }) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Collections should be fetched even while sync is still pending
    await waitFor(() => {
      expect(fetchOrder).toContain('collections')
    })

    // Sync is still pending — verify collections were requested before sync finished
    expect(fetchOrder.indexOf('collections')).toBeLessThanOrEqual(fetchOrder.indexOf('sync'))

    // Now complete the sync
    syncResolve({ ok: true, json: () => Promise.resolve({
      albums: [ALBUM_A],
      done: true,
      next_offset: 1,
      spotify_total: 1,
      synced_this_page: 1,
    })})

    // Wait for everything to settle
    await waitFor(() => {
      expect(fetchOrder).toContain('sync-complete')
    })

    clearLocalStorageCache()
  })

  // 3. sync-complete called with accumulated albums
  it('calls sync-complete with all accumulated albums from sync pages', async () => {
    seedLocalStorageCache([ALBUM_A])

    let syncCompleteBody = null

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        syncCompleteBody = JSON.parse(options.body)
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        const body = JSON.parse(options.body)
        if (body.offset === 0) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({
            albums: [ALBUM_A, ALBUM_B],
            done: false,
            next_offset: 2,
            spotify_total: 3,
            synced_this_page: 2,
          })})
        }
        // Page 2
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          albums: [ALBUM_C],
          done: true,
          next_offset: 3,
          spotify_total: 3,
          synced_this_page: 1,
        })})
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [ALBUM_A], total: 1, last_synced: null }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Wait for sync-complete to be called
    await waitFor(() => {
      expect(syncCompleteBody).not.toBeNull()
    })

    // Verify it received all 3 albums from both pages
    expect(syncCompleteBody.albums).toHaveLength(3)
    expect(syncCompleteBody.albums.map(a => a.service_id)).toEqual(['a1', 'b2', 'c3'])

    clearLocalStorageCache()
  })

  // 4. Cold start renders albums immediately after Supabase cache returns, before sync completes
  it('renders albums and hides spinner on cold start as soon as Supabase cache returns, before sync completes', async () => {
    clearLocalStorageCache()

    const SERVER_ALBUMS = [
      { service_id: 'srv1', name: 'Server Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]

    let resolveSync
    const syncPromise = new Promise(res => { resolveSync = res })

    global.fetch = vi.fn().mockImplementation((url, options) => {
      // Sync hangs until explicitly resolved
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return syncPromise
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      // Supabase cache returns albums immediately
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: SERVER_ALBUMS, total: 1, last_synced: null }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Spinner should disappear and Library nav should be available even though sync is still pending
    const libraryBtn = await screen.findByRole('button', { name: /^library( syncing)?$/i })
    await userEvent.click(libraryBtn)
    expect(await screen.findByText('Server Album')).toBeInTheDocument()

    // The cold-start loading message should NOT be visible
    expect(screen.queryByText(/syncing your library/i)).not.toBeInTheDocument()

    // Now resolve sync so the component can finish cleanly
    resolveSync({ ok: true, json: () => Promise.resolve({
      albums: SERVER_ALBUMS,
      done: true,
      next_offset: 1,
      spotify_total: 1,
      synced_this_page: 1,
    })})

    // Verify sync completes — syncing pulse should eventually stop
    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /^library$/i })
      expect(btn.querySelector('.animate-pulse')).not.toBeInTheDocument()
    })

    clearLocalStorageCache()
  })

  // 5. Cold start drops into main UI immediately without full-screen spinner
  it('cold start drops into main UI immediately without full-screen spinner', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    clearLocalStorageCache()

    let resolveLibrary
    const libraryPromise = new Promise(res => { resolveLibrary = res })
    let resolveCollections
    const collectionsPromise = new Promise(res => { resolveCollections = res })

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return libraryPromise
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/collections')) {
        return collectionsPromise
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // No full-screen "syncing your library" message should appear
    expect(screen.queryByText(/syncing your library/i)).not.toBeInTheDocument()

    // Main UI should render immediately — Home button visible in nav
    expect(screen.getByRole('button', { name: /home/i })).toBeInTheDocument()

    // Clean up: resolve pending promises so component unmounts cleanly
    resolveLibrary({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
    resolveCollections({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
    await waitFor(() => {})
  })

  // 6. Existing state preserved on loadData — collections/albumCollectionMap not cleared
  it('does not clear collections state at start of loadData', async () => {
    seedLocalStorageCache([ALBUM_A])

    const collectionsData = [
      { id: 'col-1', name: 'My Collection', album_count: 1, updated_at: '2025-01-01T00:00:00Z' },
    ]

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          albums: [ALBUM_A],
          done: true,
          next_offset: 1,
          spotify_total: 1,
          synced_this_page: 1,
        })})
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/collections/col-1/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [ALBUM_A] }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(collectionsData) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [ALBUM_A], total: 1, last_synced: null }) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Wait for initial load to complete — collections should be populated
    await waitFor(() => {
      const calls = global.fetch.mock.calls
      const syncCompleteCalls = calls.filter(([u]) => u.includes('/library/sync-complete'))
      expect(syncCompleteCalls.length).toBeGreaterThanOrEqual(1)
    })

    // Navigate to Collections tab — our collection should be visible
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    expect(await screen.findByText('My Collection')).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — listen counts', () => {
  it('fetches /library/listen-counts after library loads', async () => {
    seedLocalStorageCache()

    let listenCountsFetched = false
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/listen-counts')) {
        listenCountsFetched = true
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ counts: { abc123: 5 } }) })
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1 }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await waitFor(() => {
      expect(listenCountsFetched).toBe(true)
    })

    clearLocalStorageCache()
  })

  it('increments listen count locally after playing an album', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const TEST_ALBUMS = [
      { service_id: 'play-test-1', name: 'Playable Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(TEST_ALBUMS)

    let historyLogCalled = false
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/listen-counts')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ counts: { 'play-test-1': 3 } }) })
      }
      if (url.includes('/home/history/log') && options?.method === 'POST') {
        historyLogCalled = true
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: TEST_ALBUMS, total: 1 }) })
      }
      if (url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ is_playing: false, track: null, device: null }) })
      }
      if (url.includes('/playback/play')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home') && !url.includes('/history')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Navigate to Library and wait for albums to render
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText('Playable Album')).toBeInTheDocument()

    // Wait for listen counts to load — the count should show "3"
    await waitFor(() => {
      expect(screen.getByText('3')).toBeInTheDocument()
    })

    // Open the album page and press Play
    await userEvent.click(document.getElementById('row-album-play-test-1'))
    const albumPage = await screen.findByTestId('album-page')
    await userEvent.click(within(albumPage).getByRole('button', { name: 'Play' }))
    await userEvent.click(within(albumPage).getByRole('button', { name: 'Back' }))

    // After playing, the listen count should increment from 3 to 4
    await waitFor(() => {
      expect(historyLogCalled).toBe(true)
    })
    await waitFor(() => {
      expect(screen.getByText('4')).toBeInTheDocument()
    })

    clearLocalStorageCache()
  })

  it('does not log history or bump listen count when play fails (#138 stale device)', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const TEST_ALBUMS = [
      { service_id: 'play-test-1', name: 'Playable Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(TEST_ALBUMS)

    let historyLogCalled = false
    let playCalled = false
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/listen-counts')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ counts: { 'play-test-1': 3 } }) })
      }
      if (url.includes('/home/history/log') && options?.method === 'POST') {
        historyLogCalled = true
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: TEST_ALBUMS, total: 1 }) })
      }
      if (url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ is_playing: false, track: null, device: null }) })
      }
      if (url.includes('/playback/play')) {
        playCalled = true
        return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ detail: 'Spotify API error' }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home') && !url.includes('/history')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText('Playable Album')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('3')).toBeInTheDocument()
    })

    await userEvent.click(document.getElementById('row-album-play-test-1'))
    const albumPage = await screen.findByTestId('album-page')
    await userEvent.click(within(albumPage).getByRole('button', { name: 'Play' }))
    await userEvent.click(within(albumPage).getByRole('button', { name: 'Back' }))

    await waitFor(() => expect(playCalled).toBe(true))
    expect(await screen.findByText(/couldn.t start playback/i)).toBeInTheDocument()
    expect(historyLogCalled).toBe(false)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.queryByText('4')).not.toBeInTheDocument()

    clearLocalStorageCache()
  })

  it('does not block library loading if listen-counts fails', async () => {
    seedLocalStorageCache()

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/listen-counts')) {
        return Promise.reject(new Error('listen-counts failed'))
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: CACHED_ALBUMS, total: 1 }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Library should still load despite listen-counts failure
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText('Cached Album')).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — BulkAddBar clears on view change', () => {
  it('clears selected albums and hides BulkAddBar when navigating away from library', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const TEST_ALBUMS = [
      { service_id: 'sel-1', name: 'Selectable Album', artists: ['Artist'], image_url: null, release_date: '2020', total_tracks: 10, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(TEST_ALBUMS)
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: TEST_ALBUMS, total: 1 }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    // Navigate to Library
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    expect(await screen.findByText('Selectable Album')).toBeInTheDocument()

    // Select an album via the toggle button
    const selectBtn = screen.getByRole('button', { name: /add to collection/i })
    await userEvent.click(selectBtn)

    // BulkAddBar should now be visible
    expect(screen.getByRole('button', { name: /clear selection/i })).toBeInTheDocument()

    // Navigate away to Home
    await userEvent.click(screen.getByRole('button', { name: /home/i }))

    // BulkAddBar should be gone (selection cleared)
    expect(screen.queryByRole('button', { name: /clear selection/i })).not.toBeInTheDocument()

    clearLocalStorageCache()
  })
})

function setupBrowserFetch({ tags = [] } = {}) {
  global.fetch = vi.fn().mockImplementation((url, options) => {
    if (url.includes('/library/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
    }
    if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
    }
    if (url.includes('/library/albums') && !url.includes('/tracks')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
    }
    if (url.endsWith('/folders') && !url.includes('/collections')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(tags) })
    }
    if (url.includes('/collections') && url.endsWith('/folders') && options?.method === 'PUT') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    }
    if (url.includes('/collections') && options?.method === 'POST' && !url.includes('/albums')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'new-col', name: 'Road trip', album_count: 0 }) })
    }
    if (url.includes('/collections') && url.includes('/albums')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [] }) })
    }
    if (url.includes('/collections')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
    }
    if (url.includes('/home')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
  })
}

const createCollectionCalls = () => global.fetch.mock.calls.filter(
  ([url, opts]) => url.includes('/collections') && opts?.method === 'POST' && !url.includes('/albums')
)

describe('App — collections browser "+" menu', () => {
  it('the desktop nav no longer has its own create-collection button', async () => {
    seedLocalStorageCache()
    setupBrowserFetch()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    expect(screen.queryByRole('button', { name: /create collection/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()
    clearLocalStorageCache()
  })

  it('New collection at root creates it without a folder', async () => {
    seedLocalStorageCache()
    setupBrowserFetch()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New collection' }))
    await userEvent.type(screen.getByPlaceholderText(/collection name/i), 'Road trip{Enter}')
    await waitFor(() => expect(createCollectionCalls()).toHaveLength(1))
    expect(JSON.parse(createCollectionCalls()[0][1].body)).toEqual({ name: 'Road trip' })
    const folderPuts = global.fetch.mock.calls.filter(([url, o]) => url.endsWith('/new-col/folders') && o?.method === 'PUT')
    expect(folderPuts).toHaveLength(0)
    clearLocalStorageCache()
  })

  it('Escape cancels without creating', async () => {
    seedLocalStorageCache()
    setupBrowserFetch()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New collection' }))
    await userEvent.type(screen.getByPlaceholderText(/collection name/i), 'Road trip{Escape}')
    expect(screen.queryByPlaceholderText(/collection name/i)).not.toBeInTheDocument()
    expect(createCollectionCalls()).toHaveLength(0)
    clearLocalStorageCache()
  })

  it('New collection inside a folder puts it in that folder', async () => {
    seedLocalStorageCache()
    setupBrowserFetch({ tags: [{ id: 'tag-1', name: 'mood', parent_tag_id: null, position: 0 }] })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Open folder mood' }))
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New collection' }))
    await userEvent.type(screen.getByPlaceholderText(/collection name/i), 'Road trip{Enter}')
    await waitFor(() => {
      const put = global.fetch.mock.calls.find(([url, o]) => url.endsWith('/collections/new-col/folders') && o?.method === 'PUT')
      expect(put).toBeTruthy()
      expect(JSON.parse(put[1].body)).toEqual({ folder_ids: ['tag-1'] })
    })
    clearLocalStorageCache()
  })

  it('New folder inside a folder creates a child tag', async () => {
    seedLocalStorageCache()
    setupBrowserFetch({ tags: [{ id: 'tag-1', name: 'mood', parent_tag_id: null, position: 0 }] })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Open folder mood' }))
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
    await userEvent.type(screen.getByPlaceholderText(/folder name/i), 'Chill{Enter}')
    await waitFor(() => {
      const post = global.fetch.mock.calls.find(([url, o]) => url.endsWith('/folders') && o?.method === 'POST')
      expect(post).toBeTruthy()
      expect(JSON.parse(post[1].body)).toEqual({ name: 'Chill', parent_tag_id: 'tag-1' })
    })
    clearLocalStorageCache()
  })
})

describe('App — collection folder membership', () => {
  function setup(putResult) {
    let resolvePut
    const putPromise = new Promise(r => { resolvePut = r })
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.endsWith('/folders') && !url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'rock', name: 'Rock', parent_tag_id: null, position: 0 }]) })
      }
      if (url.endsWith('/collections/c1/folders') && options?.method === 'PUT') {
        return putPromise.then(() => putResult)
      }
      if (url.includes('/collections') && url.includes('/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [] }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'c1', name: 'Mix', album_count: 0 }]) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
    return () => resolvePut()
  }

  async function openPickerAndAddRock() {
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(await screen.findByText('Mix'))
    await userEvent.click(await screen.findByRole('button', { name: 'Add to folder' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Add to Folder' })).getByRole('button', { name: 'Rock' }))
  }

  it('adds the collection to a folder immediately, before the server answers', async () => {
    seedLocalStorageCache()
    const resolvePut = setup({ ok: true, json: () => Promise.resolve({}) })
    await openPickerAndAddRock()
    expect(screen.getByTestId('collection-folder-picker').textContent).toContain('In: Rock')
    resolvePut()
    await waitFor(() => expect(screen.getByTestId('collection-folder-picker').textContent).toContain('In: Rock'))
    clearLocalStorageCache()
  })

  it('loads folder membership from GET /collection-folders', async () => {
    seedLocalStorageCache()
    const base = global.fetch
    setup({ ok: true, json: () => Promise.resolve({}) })
    const inner = global.fetch
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.endsWith('/collection-folders')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ c1: ['rock'] }) })
      }
      return inner(url, options)
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    // Mix is filed under Rock, so it shows inside that folder, not at the root.
    await userEvent.click(await screen.findByRole('button', { name: 'Open folder Rock' }))
    await userEvent.click(await screen.findByText('Mix'))
    await waitFor(() => expect(screen.getByTestId('collection-folder-picker').textContent).toContain('In: Rock'))
    expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/collection-folders'))).toBe(true)
    global.fetch = base
    clearLocalStorageCache()
  })

  it('rolls back when the server rejects the change', async () => {
    seedLocalStorageCache()
    const resolvePut = setup({ ok: false, json: () => Promise.resolve({}) })
    await openPickerAndAddRock()
    expect(screen.getByTestId('collection-folder-picker').textContent).toContain('In: Rock')
    resolvePut()
    await waitFor(() => expect(screen.getByTestId('collection-folder-picker').textContent).toContain('Not in a folder'))
    clearLocalStorageCache()
  })
})

describe('App — collection mosaics cache', () => {
  const INDEX = {
    collections: {
      c1: { album_ids: ['a1', 'a2'], covers: [
        { service_id: 'a1', name: 'Cover One', image_url: 'http://img/a1.jpg' },
        { service_id: 'a2', name: 'Cover Two', image_url: 'http://img/a2.jpg' },
      ] },
    },
  }

  function setup({ indexFails = false } = {}) {
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.endsWith('/collections/album-index')) {
        if (indexFails) return Promise.reject(new Error('index failed'))
        return Promise.resolve({ ok: true, json: () => Promise.resolve(INDEX) })
      }
      if (url.includes('/albums/bulk') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ album_count: 3 }) })
      }
      if (url.includes('/collections') && url.includes('/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [] }) })
      }
      if (url.endsWith('/folders')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'c1', name: 'Mix', album_count: 2 }]) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          ...HOME_OK,
          recently_added: [{ service_id: 'new1', name: 'Fresh Album', image_url: 'http://img/new1.jpg' }],
          recently_played: [],
        }) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  }

  const perCollectionAlbumGets = () =>
    global.fetch.mock.calls.filter(([url, o]) => /\/collections\/[^/]+\/albums$/.test(url) && (!o?.method || o.method === 'GET'))
  const indexCalls = () => global.fetch.mock.calls.filter(([url]) => url.endsWith('/collections/album-index'))

  it('loads every collection\'s covers in one request, not one per collection', async () => {
    seedLocalStorageCache()
    setup()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    expect(await screen.findByAltText('Cover One')).toHaveAttribute('src', 'http://img/a1.jpg')
    expect(indexCalls()).toHaveLength(1)
    expect(perCollectionAlbumGets()).toHaveLength(0)
    clearLocalStorageCache()
  })

  it('switching away and back to Collections shows mosaics instantly with no new requests', async () => {
    seedLocalStorageCache()
    setup()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await screen.findByAltText('Cover One')
    await userEvent.click(screen.getByRole('button', { name: /^home$/i }))
    await userEvent.click(screen.getByRole('button', { name: /collections/i }))
    // present synchronously on return — no loading round-trip
    expect(screen.getByAltText('Cover One')).toBeInTheDocument()
    expect(indexCalls()).toHaveLength(1)
    expect(perCollectionAlbumGets()).toHaveLength(0)
    clearLocalStorageCache()
  })

  it('still loads when the album index request fails', async () => {
    seedLocalStorageCache()
    setup({ indexFails: true })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    expect(await screen.findByText('Mix')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
    clearLocalStorageCache()
  })

  it('refreshes covers in the background after collection membership changes', async () => {
    seedLocalStorageCache()
    setup()
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await screen.findByAltText('Cover One')
    await userEvent.click(await screen.findByRole('button', { name: /select fresh album/i }))
    await userEvent.click(screen.getByRole('button', { name: /add to collection/i }))
    await userEvent.click(within(screen.getByRole('listbox', { name: 'Collection picker' })).getByText('Mix'))
    await waitFor(() => expect(indexCalls().length).toBe(2), { timeout: 3000 })
    expect(perCollectionAlbumGets()).toHaveLength(0)
    clearLocalStorageCache()
  })
})

describe('App — tag manager routing', () => {
  it('"Manage folders" in the + menu opens the FolderManagerPage view', async () => {
    seedLocalStorageCache()
    setupBrowserFetch({ tags: [{ id: 'tag-1', name: 'mood', parent_tag_id: null, position: 0 }] })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Manage folders' }))
    expect(await screen.findByRole('heading', { name: /^folders$/i })).toBeInTheDocument()
    clearLocalStorageCache()
  })
})

// Regression for #152 — opening a collection whose albums have artist
// entries as objects ({id, name}) used to trigger React error #31 because
// the artist objects were rendered directly. handleEnterCollection now
// normalizes via flattenArtists.
describe('App — collection open with object-shaped artists [#152]', () => {
  it('opens a collection containing albums with artist objects without crashing', async () => {
    seedLocalStorageCache([])

    const collectionsData = [
      { id: 'col-1', name: 'Trip', album_count: 1, updated_at: '2025-01-01T00:00:00Z' },
    ]
    const albumWithArtistObjects = {
      service_id: 'alb-obj-1',
      name: 'Object Artist Album',
      artists: [{ id: 'art-1', name: 'Cached Artist' }],
      image_url: null,
      release_date: '2020',
      total_tracks: 10,
      added_at: '2021-01-01T00:00:00Z',
    }

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
      }
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/collections/col-1/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [albumWithArtistObjects] }) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(collectionsData) })
      }
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /collections/i }))
    const row = await screen.findByText('Trip')
    await userEvent.click(row)

    // CollectionDetailHeader appears with the collection name input — proves
    // the detail view rendered without throwing. The artist name should
    // appear as text rather than crashing the tree.
    await waitFor(() => {
      expect(screen.getByDisplayValue('Trip')).toBeInTheDocument()
    })
    expect(screen.getByText(/Cached Artist/)).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — Spotify rate limit', () => {
  function quotaFetch() {
    return vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ detail: 'rate-limited', code: 'spotify_quota_exceeded', retry_after: 60 }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          ),
        )
      }
      if (url.includes('/library/albums')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(LIBRARY_OK) })
      }
      if (url.includes('/collections')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      }
      if (url.includes('/home')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  }

  afterEach(async () => {
    clearLocalStorageCache()
    const { resetSpotifyRateLimit } = await import('./api')
    resetSpotifyRateLimit()
  })

  it('shows a calm rate-limit notice over a warm library', async () => {
    seedLocalStorageCache()
    global.fetch = quotaFetch()

    render(<App />)
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/spotify is rate-limiting us/i),
    )
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument()
  })

  it('shows the calm notice instead of a raw error on cold start', async () => {
    clearLocalStorageCache()
    global.fetch = quotaFetch()

    render(<App />)
    await waitFor(() =>
      expect(screen.getAllByText(/spotify is rate-limiting us/i).length).toBeGreaterThan(0),
    )
    expect(screen.queryByText(/library sync failed/i)).not.toBeInTheDocument()
  })
})

describe('App — album page', () => {
  it('clicking an album in the library opens its page with tracks, stats and collections', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const albums = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], label: 'Warp', album_type: 'album', release_date: '2020-05-01', release_date_precision: 'day', image_url: null, total_tracks: 2, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albums)

    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/library/albums/abc123/stats')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ play_count: 4, last_played_at: null }) })
      }
      if (url.includes('/library/albums/abc123/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [
          { service_id: 't1', track_number: 1, name: 'First Song', duration: '3:00', duration_ms: 180000 },
          { service_id: 't2', track_number: 2, name: 'Second Song', duration: '2:00', duration_ms: 120000 },
        ] }) })
      }
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums, total: 1 }) })
      if (url.includes('/collections/album-index')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ collections: { c1: { album_ids: ['abc123'], covers: [] } } }) })
      }
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'c1', name: 'Rainy Days', album_count: 1 }]) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await screen.findByText('Test Album')
    await userEvent.click(document.getElementById('row-album-abc123'))

    const sheet = await screen.findByTestId('album-page')
    expect(within(sheet).getByRole('heading', { name: 'Test Album' })).toBeInTheDocument()
    expect(within(sheet).getByText('Warp')).toBeInTheDocument()
    expect(await within(sheet).findByText('Second Song')).toBeInTheDocument()
    expect(within(sheet).getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks · 5 min')
    expect(await within(sheet).findByTestId('album-plays')).toHaveTextContent('4')
    expect(await within(sheet).findByRole('button', { name: 'Rainy Days' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Back' })).toHaveTextContent('Library')

    await userEvent.click(within(sheet).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).not.toBeInTheDocument())

    clearLocalStorageCache()
  })

  it('switching tabs leaves the album page', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    const albums = [{ service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null, release_date: '2020', total_tracks: 1, added_at: '2021-01-01T00:00:00Z' }]
    seedLocalStorageCache(albums)
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/stats')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ play_count: 0, last_played_at: null }) })
      if (url.includes('/tracks')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^library( syncing)?$/i }))
    await screen.findByText('Test Album')
    await userEvent.click(document.getElementById('row-album-abc123'))
    await screen.findByTestId('album-page')
    // Same tab again still leaves the page
    await userEvent.click(screen.getByRole('button', { name: /^library( syncing)?$/i }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).not.toBeInTheDocument())

    clearLocalStorageCache()
  })
})

describe('App — album page from Home tiles', () => {
  it('a Home tile opens the album page, using the library copy when the album is in the library', async () => {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    const albums = [
      { service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], label: 'Warp', image_url: null, release_date: '2020', total_tracks: 2, added_at: '2021-01-01T00:00:00Z' },
    ]
    seedLocalStorageCache(albums)
    const home = {
      recently_played: [{ service_id: 'abc123', name: 'Test Album', artists: ['Test Artist'], image_url: null }],
      recently_added: [],
      recommended: [{ service_id: 'zzz999', name: 'Not In Library', artists: ['Someone'], image_url: null }],
      rediscover: [],
    }
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/stats')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ play_count: 1, last_played_at: null }) })
      if (url.includes('/tracks')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums, total: 1 }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(home) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<App />)

    await userEvent.click((await screen.findAllByTestId('album-item-abc123'))[0])
    let sheet = await screen.findByTestId('album-page')
    // Label comes from the library cache, not the /home payload
    expect(within(sheet).getByText('Warp')).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).not.toBeInTheDocument())

    await userEvent.click(screen.getAllByTestId('album-item-zzz999')[0])
    sheet = await screen.findByTestId('album-page')
    expect(within(sheet).getByRole('heading', { name: 'Not In Library' })).toBeInTheDocument()

    clearLocalStorageCache()
  })
})

describe('App — album page from now playing', () => {
  function setup(playbackState, albums) {
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    seedLocalStorageCache(albums)
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(SYNC_DONE) })
      }
      if (url.includes('/playback/state')) return Promise.resolve({ ok: true, json: () => Promise.resolve(playbackState) })
      if (url.includes('/stats')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ play_count: 0, last_played_at: null }) })
      if (url.includes('/tracks')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ tracks: [] }) })
      if (url.includes('/library/albums')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums, total: albums.length }) })
      if (url.includes('/collections')) return Promise.resolve({ ok: true, json: () => Promise.resolve(COLLECTIONS_OK) })
      if (url.includes('/home')) return Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_OK) })
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  }

  it('the playback bar opens the page for the library album', async () => {
    const albums = [{ service_id: 'album-1', name: 'Currently Playing Album', artists: ['Artist A'], label: 'Warp', image_url: null, release_date: '2023', total_tracks: 12, added_at: '2023-01-01T00:00:00Z' }]
    setup({ is_playing: true, track: { name: 'Track 1', album: 'Currently Playing Album', album_service_id: 'album-1', artists: ['Artist A'] }, device: { name: 'Mac' } }, albums)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Go to now playing album' }))
    const sheet = await screen.findByTestId('album-page')
    expect(within(sheet).getByText('Warp')).toBeInTheDocument()
    clearLocalStorageCache()
  })

  it('falls back to the playback track when the album is not in the library', async () => {
    setup({ is_playing: true, track: { name: 'Track 1', album: 'Stranger Album', album_service_id: 'ext-1', artists: ['Someone'] }, device: { name: 'Mac' } }, [])
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Go to now playing album' }))
    const sheet = await screen.findByTestId('album-page')
    expect(within(sheet).getByRole('heading', { name: 'Stranger Album' })).toBeInTheDocument()
    expect(within(sheet).getByText('Someone')).toBeInTheDocument()
    clearLocalStorageCache()
  })

  it('Digest rows open the album page', async () => {
    setup({ is_playing: false, track: null, device: null }, [])
    const digest = { days: [{ date: '2026-04-16', plays: [{ album: { service_id: 'h1', name: 'Played Album', artists: ['A'], image_url: null }, played_at: '2026-04-16T15:30:00Z' }] }], has_more: false, next_cursor: null }
    const base = global.fetch
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (url.includes('/digest/history')) return Promise.resolve({ ok: true, json: () => Promise.resolve(digest) })
      if (url.includes('/digest/')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ days: [], top_albums: [], top_artists: [] }) })
      return base(url, options)
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /digest/i }))
    await userEvent.click(await screen.findByText('Played Album'))
    expect(await screen.findByTestId('album-page')).toBeInTheDocument()
    clearLocalStorageCache()
  })
})
