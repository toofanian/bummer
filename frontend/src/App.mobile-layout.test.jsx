// App.mobile-layout.test.jsx (separate file to avoid conflicting with existing App.test.jsx)
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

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
import { mockFetchImpl } from './test/startupMock'

// Mock fetch to handle the full loadData chain
beforeEach(() => {
  // Ensure tests don't hit onboarding gate
  localStorage.setItem('spotify_client_id', 'test-client-id')
  global.fetch = mockFetchImpl((url, options) => {
    if (url.includes('/library/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
    }
    if (url.includes('/library/sync') && !url.includes('/sync-complete') && options?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          albums: [],
          synced_this_page: 0,
          spotify_total: 0,
          next_offset: 0,
          done: true,
        }),
      })
    }
    if (url.includes('/library/albums') && !url.includes('/tracks')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ albums: [], total: 0, last_synced: null }) })
    }
    if (url.includes('/collections')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    }
    if (url.includes('/home')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ recently_played: [], recently_added: [], rediscover: [], recommended: [] }) })
    }
    if (url.includes('/digest/changelog')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ days: [] }) })
    }
    if (url.includes('/digest/history')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ days: [], has_more: false, next_cursor: null }) })
    }
    if (url.includes('/digest/stats')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ period_days: 30, top_albums: [], top_artists: [] }) })
    }
    // Default for playback polling etc
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
  })
})

function mockMatchMedia(matches) {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

describe('App layout', () => {
  it('renders without crashing on desktop', () => {
    mockMatchMedia(false) // > 768px
    expect(() => render(<App />)).not.toThrow()
  })

  it('renders without crashing on mobile', () => {
    mockMatchMedia(true) // <= 768px
    expect(() => render(<App />)).not.toThrow()
  })

  it('has no top bar or Bummer name on the phone (#281)', async () => {
    mockMatchMedia(true)
    render(<App />)
    await waitFor(() => screen.getByTestId('mobile-content-area'))
    expect(document.querySelector('header')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Bummer' })).not.toBeInTheDocument()
  })

  it('starts the phone page right under the status bar (#281)', async () => {
    mockMatchMedia(true)
    render(<App />)
    const content = await waitFor(() => screen.getByTestId('mobile-content-area'))
    expect(content.parentElement.className).toMatch(/pt-\[var\(--app-top-inset\)\]/)
  })

  it('opens Settings from the bottom bar on the phone (#281)', async () => {
    mockMatchMedia(true)
    render(<App />)
    const settings = await waitFor(() => screen.getByRole('button', { name: 'Settings' }))
    await userEvent.click(settings)
    expect(await screen.findByText('Your library')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings' }).className).toContain('text-accent')
  })

  it('has a search icon in the Library row on the phone, not on Home (#281)', async () => {
    mockMatchMedia(true)
    render(<App />)
    await waitFor(() => screen.getByTestId('mobile-content-area'))
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Library' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Search' }))
    // #292: the search bar opens in the Library row, not as a full-screen overlay.
    const box = await screen.findByRole('textbox', { name: 'Search…' })
    expect(box.closest('.fixed')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Albums' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox', { name: 'Search…' })).not.toBeInTheDocument()
  })

  it('has no top bar on desktop: a left rail with Home, Library, Tags, Digest and Settings (#281, #354)', async () => {
    mockMatchMedia(false)
    render(<App />)
    const rail = await waitFor(() => screen.getByRole('navigation', { name: 'Main' }))
    expect(document.querySelector('header')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Bummer' })).not.toBeInTheDocument()
    expect(within(rail).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Home', 'Library', 'Tags', 'Digest', 'Settings'])
  })

  it('shows Albums/Artists tabs in library content area on mobile', async () => {
    mockMatchMedia(true)
    render(<App />)
    // Navigate to library view via bottom tab bar
    const libraryTab = await waitFor(() => screen.getByRole('button', { name: /library/i }))
    await userEvent.click(libraryTab)
    // Should find Albums and Artists tabs inside the content area (not header)
    const albumsTab = await waitFor(() => screen.getByRole('tab', { name: /albums/i }))
    const artistsTab = screen.getByRole('tab', { name: /artists/i })
    expect(albumsTab).toBeInTheDocument()
    expect(artistsTab).toBeInTheDocument()
  })

  it('shows a Labels tab in the mobile library tab bar', async () => {
    mockMatchMedia(true)
    render(<App />)
    const libraryTab = await waitFor(() => screen.getByRole('button', { name: /library/i }))
    await userEvent.click(libraryTab)
    expect(await waitFor(() => screen.getByRole('tab', { name: /labels/i }))).toBeInTheDocument()
  })

  it('digest columns have bottom padding and hidden scrollbars on desktop', async () => {
    mockMatchMedia(false) // desktop
    render(<App />)
    // Navigate to digest view via sidebar
    const digestBtn = await waitFor(() => screen.getByRole('button', { name: 'Digest' }))
    await userEvent.click(digestBtn)
    // Wait for digest content to render
    await waitFor(() => {
      expect(screen.getByText('Library Changes')).toBeInTheDocument()
    })
    // Each digest column should have pb-20 and prompt-row-scroll
    const columns = document.querySelectorAll('.overflow-y-auto.pb-20.prompt-row-scroll')
    expect(columns.length).toBe(3)
  })

  it('hides desktop search input on home page', async () => {
    mockMatchMedia(false) // desktop
    render(<App />)
    await waitFor(() => screen.getByRole('navigation', { name: 'Main' }))
    // Home is the default view — search input should not be rendered
    expect(screen.queryByPlaceholderText('Search…')).not.toBeInTheDocument()
  })

  it('shows the desktop search box in the Library tab row (#281)', async () => {
    mockMatchMedia(false) // desktop
    render(<App />)
    await waitFor(() => screen.getByRole('navigation', { name: 'Main' }))
    await userEvent.click(screen.getByRole('button', { name: 'Library' }))
    expect(screen.getByPlaceholderText('Search…')).toBeInTheDocument()
  })

  it('reserves MiniPlaybackBar padding even when no track is playing (Connect a device state)', async () => {
    mockMatchMedia(true) // mobile
    render(<App />)
    // Wait for the app to finish loading and render the mobile layout
    const contentArea = await waitFor(() => screen.getByTestId('mobile-content-area'))
    // MiniPlaybackBar shows "Connect a device" when no track/device/playing,
    // so content area should reserve the full 106px (50px tab bar + 56px mini bar)
    expect(contentArea.style.paddingBottom).toContain('106px')
    expect(contentArea.style.paddingBottom).toContain('var(--tab-bar-inset)')
  })

  it('mobile library view has a single vertical scroller that contains overscroll', async () => {
    mockMatchMedia(true) // mobile
    render(<App />)
    const libraryTab = await waitFor(() => screen.getByRole('button', { name: 'Library' }))
    await userEvent.click(libraryTab)
    await waitFor(() => screen.getByRole('button', { name: 'Filter: All albums' }))
    const contentArea = screen.getByTestId('mobile-content-area')
    // Nested scrollers chain iOS rubber-band overscroll up to the page, so
    // only one element in the content area may scroll vertically …
    // (Screens of other tabs stay mounted but hidden, #295.)
    const scrollers = [...contentArea.querySelectorAll('.overflow-y-auto')].filter(el => !el.closest('[aria-hidden="true"]'))
    expect(scrollers.length).toBe(1)
    // … and it must not hand its overscroll to its ancestors.
    expect(scrollers[0].className).toContain('overscroll-y-contain')
    // overflow-y:auto silently makes overflow-x auto too, so a too-wide child
    // would let the pane rubber-band sideways on iOS.
    expect(scrollers[0].className).toContain('overflow-x-hidden')
  })

  it('mobile home view scrollers contain overscroll', async () => {
    mockMatchMedia(true)
    render(<App />)
    await waitFor(() => screen.getByTestId('mobile-content-area'))
    // Every vertical scroller in the mobile content area contains overscroll.
    const contentArea = screen.getByTestId('mobile-content-area')
    contentArea.querySelectorAll('.overflow-y-auto').forEach(el => {
      expect(el.className).toContain('overscroll-y-contain')
      expect(el.className).toContain('overflow-x-hidden')
    })
  })

  // Switching tabs used to rebuild the screen every time, which flashed on
  // the phone (#295): a loading line, covers repainting, the sub-tab reset.
  it('keeps a tab screen as it was when switching away and back on the phone (#295)', async () => {
    mockMatchMedia(true)
    render(<App />)
    await userEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Digest' })))
    const changes = await screen.findByText('No changes recorded yet.')
    const changelogCalls = () => global.fetch.mock.calls.filter(([url]) => url.includes('/digest/changelog')).length
    await waitFor(() => expect(changelogCalls()).toBe(1))
    await userEvent.click(screen.getByRole('button', { name: 'Home' }))
    await userEvent.click(screen.getByRole('button', { name: 'Digest' }))
    // Same screen, no loading line in between.
    expect(screen.queryByTestId('digest-loading')).not.toBeInTheDocument()
    expect(screen.getByText('No changes recorded yet.')).toBe(changes)
  })

  it('refreshes a tab quietly in the background when going back to it (#295)', async () => {
    mockMatchMedia(true)
    render(<App />)
    const homeCalls = () => global.fetch.mock.calls.filter(([url]) => url.includes('/home') && !url.includes('/home/history')).length
    await waitFor(() => expect(homeCalls()).toBe(1))
    await userEvent.click(screen.getByRole('button', { name: 'Library' }))
    await userEvent.click(screen.getByRole('button', { name: 'Home' }))
    expect(screen.queryByTestId('home-loading')).not.toBeInTheDocument()
    await waitFor(() => expect(homeCalls()).toBe(2))
  })

  it('hides the screens of other tabs instead of removing them (#295)', async () => {
    mockMatchMedia(true)
    render(<App />)
    await waitFor(() => screen.getByTestId('mobile-content-area'))
    await userEvent.click(screen.getByRole('button', { name: 'Library' }))
    await waitFor(() => screen.getByRole('button', { name: 'Filter: All albums' }))
    const home = screen.getByText('Start playing albums to see your listening history here.')
    expect(home.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(home.closest('[inert]')).not.toBeNull()
  })

  it('loads artist photos ahead, so the first open of Artists shows them at once (#295)', async () => {
    mockMatchMedia(true)
    const base = global.fetch
    global.fetch = vi.fn((url, options) => {
      if (url.includes('/library/albums') && !url.includes('/tracks')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          albums: [{ service_id: 'a1', name: 'Album', artists: ['Artist A'], image_url: null, added_at: '2026-01-01T00:00:00Z' }],
          total: 1, last_synced: '2026-01-01T00:00:00Z',
        }) })
      }
      if (url.includes('/library/artist-images')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ artist_images: {} }) })
      }
      return base(url, options)
    })
    render(<App />)
    await waitFor(() => screen.getByTestId('mobile-content-area'))
    await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.includes('/library/artist-images'))).toBe(true))
  })
})

