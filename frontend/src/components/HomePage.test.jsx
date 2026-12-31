import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import userEvent from '@testing-library/user-event'
import HomePage from './HomePage'
import { resetHomeCache } from '../homeCache'
import { useIsMobile } from '../hooks/useIsMobile'
import { swipeToPage } from '../test/swipe'

vi.mock('../hooks/useIsMobile', () => ({
  useIsMobile: vi.fn(() => false)
}))

const mockObserverInstance = {
  observe: vi.fn(),
  disconnect: vi.fn(),
  unobserve: vi.fn(),
}
global.IntersectionObserver = vi.fn(function () {
  return mockObserverInstance
})

const HOME_DATA = {
  recently_played: [
    { service_id: 'a1', name: 'Today Album', artists: ['Artist A'], image_url: 'https://img/1.jpg' },
    { service_id: 'a2', name: 'Week Album', artists: ['Artist B'], image_url: 'https://img/2.jpg' },
  ],
  recently_added: [
    { service_id: 'a5', name: 'New Album', artists: ['Artist D'], image_url: 'https://img/5.jpg' },
  ],
  rediscover: [
    { service_id: 'a3', name: 'Old Gem', artists: ['Artist C'], image_url: 'https://img/3.jpg' },
  ],
  recommended: [
    { service_id: 'a4', name: 'Try This', artists: ['Artist A'], image_url: 'https://img/4.jpg' },
  ],
}

const LARGE_SECTION = Array.from({ length: 45 }, (_, i) => ({
  service_id: `lg${i}`,
  name: `Large Album ${i}`,
  artists: ['Artist X'],
  image_url: `https://img/lg${i}.jpg`,
}))

beforeEach(() => {
  vi.restoreAllMocks()
  useIsMobile.mockReturnValue(false)
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_DATA) })
  )
})

describe('HomePage', () => {
  it('a long press on a tile asks for the album menu, not the album (#348)', async () => {
    const onAlbumMenu = vi.fn()
    const onOpenAlbum = vi.fn()
    render(<HomePage onPlay={() => {}} onOpenAlbum={onOpenAlbum} onAlbumMenu={onAlbumMenu} />)
    const tile = await screen.findByTestId('album-item-a1')
    vi.useFakeTimers()
    try {
      fireEvent.pointerDown(tile, { pointerType: 'touch', button: 0, clientX: 5, clientY: 5 })
      act(() => { vi.advanceTimersByTime(600) })
      fireEvent.pointerUp(tile)
      fireEvent.click(tile)
    } finally {
      vi.useRealTimers()
    }
    expect(onAlbumMenu).toHaveBeenCalledWith(HOME_DATA.recently_played[0], tile)
    expect(onOpenAlbum).not.toHaveBeenCalled()
    fireEvent.click(tile)
    expect(onOpenAlbum).toHaveBeenCalledWith('a1', HOME_DATA.recently_played[0])
  })

  it('leaves room for a hovered (scaled) tile and its ring so neither is clipped (#220)', async () => {
    render(<HomePage onPlay={() => {}} playingId="a1" />)
    const tile = await screen.findByTestId('album-item-a1')
    // Grid has padding on every side, including the top edge under the header
    expect(tile.parentElement).toHaveClass('p-2')
    expect(tile.parentElement).not.toHaveClass('pt-0')
    // Hovered tile paints above its neighbours instead of under the next one
    expect(tile).toHaveClass('relative', 'hover:z-10')
  })

  it('marks the playing album tile with a badge and ring, cover still visible (#220)', async () => {
    render(<HomePage onPlay={() => {}} playingId="a1" />)
    const tile = await screen.findByTestId('album-item-a1')
    expect(tile.querySelector('img')).toHaveAttribute('src', 'https://img/1.jpg')
    expect(tile.querySelector('.now-playing-art')).not.toBeNull()
    expect(tile.querySelector('.now-playing-badge')).not.toHaveClass('is-paused')
    expect(screen.getByTestId('album-item-a2').querySelector('.now-playing-badge')).toBeNull()
  })

  it('shows a paused badge on the playing tile when playback is paused', async () => {
    render(<HomePage onPlay={() => {}} playingId="a1" playbackPaused />)
    const tile = await screen.findByTestId('album-item-a1')
    expect(tile.querySelector('.now-playing-badge')).toHaveClass('is-paused')
  })

  it('renders all four columns on desktop', async () => {
    useIsMobile.mockReturnValue(false)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Recently Played')).toBeInTheDocument()
      expect(screen.getByText('Recently Added')).toBeInTheDocument()
      expect(screen.getByText('Related')).toBeInTheDocument()
      expect(screen.getByText('Lost')).toBeInTheDocument()
    })
  })

  it('renders album art in desktop columns', async () => {
    useIsMobile.mockReturnValue(false)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByAltText('Today Album')).toBeInTheDocument()
      expect(screen.getByAltText('New Album')).toBeInTheDocument()
      expect(screen.getByAltText('Try This')).toBeInTheDocument()
      expect(screen.getByAltText('Old Gem')).toBeInTheDocument()
    })
  })

  it('renders tab switcher on mobile', async () => {
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /played/i })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /added/i })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /related/i })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /lost/i })).toBeInTheDocument()
    })
  })

  it('orders the mobile tabs Added, Played, Related, Lost (#303)', async () => {
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await screen.findByRole('tab', { name: /added/i })
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Added', 'Played', 'Related', 'Lost'])
  })

  it('orders the desktop columns Added, Played, Related, Lost (#303)', async () => {
    useIsMobile.mockReturnValue(false)
    render(<HomePage onPlay={() => {}} />)
    const added = await screen.findByText('Recently Added')
    const played = screen.getByText('Recently Played')
    expect(added.compareDocumentPosition(played) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('defaults to Recently Added tab on mobile (#303)', async () => {
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByAltText('New Album')).toBeInTheDocument()
      expect(screen.queryByAltText('Today Album')).not.toBeInTheDocument()
    })
  })

  it('switches tabs on mobile', async () => {
    useIsMobile.mockReturnValue(true)
    const user = userEvent.setup()
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByAltText('New Album')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('tab', { name: /lost/i }))
    await waitFor(() => {
      expect(screen.getByAltText('Old Gem')).toBeInTheDocument()
      // The Added list stays mounted but hidden (#295).
      expect(screen.queryByRole('img', { name: 'New Album' })).not.toBeInTheDocument()
    })
  })

  it('swiping left or right on the list switches tabs on mobile (#326)', async () => {
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    const added = await screen.findByAltText('New Album')
    expect(screen.getByRole('tab', { name: /added/i })).toHaveAttribute('aria-selected', 'true')

    swipeToPage(added, 1)
    await waitFor(() => expect(screen.getByRole('tab', { name: /played/i })).toHaveAttribute('aria-selected', 'true'))

    swipeToPage(screen.getByAltText('Today Album'), 0)
    await waitFor(() => expect(screen.getByRole('tab', { name: /added/i })).toHaveAttribute('aria-selected', 'true'))
  })

  it('calls onPlay when an album is clicked', async () => {
    const onPlay = vi.fn()
    render(<HomePage onPlay={onPlay} />)
    await waitFor(() => {
      expect(screen.getByAltText('Today Album')).toBeInTheDocument()
    })
    screen.getByAltText('Today Album').closest('[data-testid]').click()
    expect(onPlay).toHaveBeenCalledWith('a1')
  })

  it('shows per-section empty state when a section has no albums', async () => {
    const sparse = {
      recently_played: [], recently_added: [],
      rediscover: HOME_DATA.rediscover, recommended: [],
    }
    global.fetch.mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(sparse) })
    )
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText(/nothing here yet/i)).toBeInTheDocument()
    })
  })

  it('keeps the usual columns when every section is empty, as for a new account (#397)', async () => {
    const empty = { recently_played: [], recently_added: [], rediscover: [], recommended: [] }
    global.fetch.mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(empty) })
    )
    useIsMobile.mockReturnValue(false)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => expect(screen.getByText('Recently Added')).toBeInTheDocument())
    expect(screen.getByText('Lost')).toBeInTheDocument()
    expect(screen.queryByText(/start playing albums/i)).toBeNull()
  })

  it('renders every album at once, so tiles never pop in while scrolling (#338)', async () => {
    const largeData = {
      ...HOME_DATA,
      recently_added: LARGE_SECTION,
    }
    global.fetch.mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(largeData) })
    )
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByTestId('album-item-lg0')).toBeInTheDocument()
    })
    expect(screen.getByTestId(`album-item-lg${LARGE_SECTION.length - 1}`)).toBeInTheDocument()
    expect(screen.queryByTestId('load-more-sentinel')).not.toBeInTheDocument()
  })

  it('loads covers straight away, over a grey square (#338)', async () => {
    const BIG = 'https://i.scdn.co/image/ab67616d0000b2736c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
    const withCover = { ...HOME_DATA, recently_added: [{ service_id: 'c1', name: 'Covered', artists: ['A'], image_url: BIG }] }
    global.fetch.mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(withCover) })
    )
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    const img = await screen.findByAltText('Covered')
    expect(img).not.toHaveAttribute('loading', 'lazy')
    expect(img).not.toHaveAttribute('decoding', 'async')
    expect(img.className).toMatch(/\bbg-surface-2\b/)
    // 300px at most: a phone tile never decodes the 640px cover.
    expect(img.getAttribute('srcset')).not.toContain(BIG)
  })

  it('renders all items without sentinel when section has 30 or fewer', async () => {
    useIsMobile.mockReturnValue(true)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByTestId('album-item-a5')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('load-more-sentinel')).not.toBeInTheDocument()
  })

  it('shows loading state initially', () => {
    global.fetch.mockReturnValueOnce(new Promise(() => {}))
    render(<HomePage onPlay={() => {}} />)
    // A grid of placeholder tiles, not a "Loading..." line (#314).
    expect(screen.getByTestId('home-loading')).toBeInTheDocument()
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0)
    expect(screen.queryByText(/loading/i)).toBeNull()
  })

  it('desktop column scroll containers have prompt-row-scroll class', async () => {
    useIsMobile.mockReturnValue(false)
    const { container } = render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Recently Played')).toBeInTheDocument()
    })
    const scrollContainers = container.querySelectorAll('.overflow-y-auto')
    expect(scrollContainers).toHaveLength(4)
    scrollContainers.forEach(el => {
      expect(el.classList.contains('prompt-row-scroll')).toBe(true)
    })
  })

  it('album cards have hover:scale-105 class for desktop hover effect', async () => {
    useIsMobile.mockReturnValue(false)
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByAltText('Today Album')).toBeInTheDocument()
    })
    const card = screen.getByTestId('album-item-a1')
    expect(card.className).toContain('hover:scale-105')
    expect(card.className).toContain('hover:brightness-110')
  })

  it('mobile scroll container has prompt-row-scroll class', async () => {
    useIsMobile.mockReturnValue(true)
    const { container } = render(<HomePage onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByAltText('New Album')).toBeInTheDocument()
    })
    const scrollContainers = container.querySelectorAll('.overflow-y-auto')
    expect(scrollContainers).toHaveLength(1)
    expect(scrollContainers[0].classList.contains('prompt-row-scroll')).toBe(true)
  })
})

describe('HomePage — album page', () => {
  it('tapping a tile opens the album page without playing', async () => {
    const onPlay = vi.fn()
    const onOpenAlbum = vi.fn()
    render(<HomePage onPlay={onPlay} onOpenAlbum={onOpenAlbum} />)
    const tiles = await screen.findAllByTestId('album-item-a1')
    await userEvent.click(tiles[0].querySelector('img'))
    expect(onOpenAlbum).toHaveBeenCalledWith('a1', expect.objectContaining({ name: 'Today Album' }))
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('tiles have no ⓘ button', async () => {
    render(<HomePage onPlay={vi.fn()} onOpenAlbum={vi.fn()} />)
    await screen.findAllByTestId('album-item-a1')
    expect(screen.queryByText('ⓘ')).toBeNull()
  })
})

describe('HomePage failures (#236)', () => {
  it('shows an error with retry instead of the "start playing" empty state', async () => {
    let fail = true
    global.fetch = vi.fn(() => fail
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_DATA) }))
    render(<HomePage onPlay={() => {}} session={{ access_token: 't' }} />)
    expect(await screen.findByRole('heading', { name: /can.t reach bummer/i })).toBeInTheDocument()
    expect(screen.queryByText(/start playing albums/i)).not.toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: /can.t reach bummer/i })).not.toBeInTheDocument())
    expect(screen.queryByText(/start playing albums/i)).not.toBeInTheDocument()
  })

  it('treats an error response as a failure', async () => {
    global.fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ code: 'server_error' }), { status: 500 })))
    render(<HomePage onPlay={() => {}} session={{ access_token: 't' }} />)
    expect(await screen.findByRole('heading', { name: /our end/i })).toBeInTheDocument()
  })
})

describe('HomePage cache (#232)', () => {
  it('shows the last Home data immediately on a revisit, then refreshes it', async () => {
    const { unmount } = render(<HomePage onPlay={() => {}} />)
    await screen.findByTestId('album-item-a1')
    unmount()

    let resolveFetch
    global.fetch = vi.fn(() => new Promise(r => { resolveFetch = r }))
    render(<HomePage onPlay={() => {}} />)
    // No loading state: the previous data is on screen at once
    expect(screen.queryByTestId('home-loading')).toBeNull()
    expect(screen.getByTestId('album-item-a1')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFetch({ ok: true, json: () => Promise.resolve({
        ...HOME_DATA,
        recently_played: [{ service_id: 'a9', name: 'Fresh', artists: ['Z'], image_url: 'https://img/9.jpg' }],
      }) })
    })
    expect(await screen.findByTestId('album-item-a9')).toBeInTheDocument()
    expect(screen.queryByTestId('album-item-a1')).toBeNull()
  })

  it('keeps the shuffled Related and Lost picks stable within a session', async () => {
    const { unmount } = render(<HomePage onPlay={() => {}} />)
    await screen.findByTestId('album-item-a3')
    unmount()

    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({
      ...HOME_DATA,
      rediscover: [{ service_id: 'r2', name: 'Reshuffled', artists: ['Q'], image_url: 'https://img/r2.jpg' }],
      recommended: [{ service_id: 'm2', name: 'Reshuffled 2', artists: ['Q'], image_url: 'https://img/m2.jpg' }],
    }) }))
    render(<HomePage onPlay={() => {}} />)
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.getByTestId('album-item-a3')).toBeInTheDocument()
    expect(screen.getByTestId('album-item-a4')).toBeInTheDocument()
    expect(screen.queryByTestId('album-item-r2')).toBeNull()
  })

  it('persists Home data per user for the next app open', async () => {
    const session = { access_token: 't', user: { id: 'u1' } }
    const { unmount } = render(<HomePage onPlay={() => {}} session={session} />)
    await screen.findByTestId('album-item-a1')
    unmount()
    resetHomeCache({ keepStorage: true })

    global.fetch = vi.fn(() => new Promise(() => {}))
    render(<HomePage onPlay={() => {}} session={session} />)
    expect(screen.getByTestId('album-item-a1')).toBeInTheDocument()
  })
})

describe('HomePage tab switching (#295)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    resetHomeCache()
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_DATA) }))
  })

  it('keeps each phone sub-tab list as it was when switching back', async () => {
    useIsMobile.mockReturnValue(true)
    const user = userEvent.setup()
    render(<HomePage onPlay={() => {}} />)
    const tile = await screen.findByTestId('album-item-a5')
    await user.click(screen.getByRole('tab', { name: 'Played' }))
    await user.click(screen.getByRole('tab', { name: 'Added' }))
    expect(screen.getByTestId('album-item-a5')).toBe(tile)
  })

  it('refreshes quietly when its tab is opened again', async () => {
    useIsMobile.mockReturnValue(true)
    const { rerender } = render(<HomePage onPlay={() => {}} active />)
    await screen.findByTestId('album-item-a5')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    rerender(<HomePage onPlay={() => {}} active={false} />)
    rerender(<HomePage onPlay={() => {}} active />)
    expect(screen.queryByTestId('home-loading')).not.toBeInTheDocument()
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
  })
})

describe('HomePage warm-up (#295)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    resetHomeCache()
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(HOME_DATA) }))
  })

  it('loads while built hidden, so the first open shows it at once', async () => {
    useIsMobile.mockReturnValue(true)
    const { rerender } = render(<HomePage onPlay={() => {}} active={false} />)
    await screen.findByTestId('album-item-a5')
    rerender(<HomePage onPlay={() => {}} active />)
    expect(screen.queryByTestId('home-loading')).not.toBeInTheDocument()
  })
})


describe('HomePage missing covers (#314)', () => {
  it('shows the album name on a placeholder instead of a blank grey tile', async () => {
    resetHomeCache()
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({
      recently_played: [], recently_added: [{ service_id: 'nc', name: 'No Art Album', artists: ['X'], image_url: null }], recommended: [], rediscover: [],
    }) }))
    render(<HomePage onPlay={() => {}} />)
    const tile = await screen.findByTestId('album-item-nc')
    expect(tile.querySelector('[data-testid="no-cover"]')).not.toBeNull()
    expect(tile.textContent).toContain('No Art Album')
  })
})
