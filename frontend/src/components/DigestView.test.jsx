import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DigestView from './DigestView'
import { stubLayout } from '../test/layout'
import { useIsMobile } from '../hooks/useIsMobile'
import { swipeToPage } from '../test/swipe'

vi.mock('../hooks/useIsMobile', () => ({
  useIsMobile: vi.fn(() => false)
}))

const changelogData = {
  days: [
    {
      date: '2026-04-29',
      events: [
        { type: 'added', album: { service_id: 'a1', name: 'New Album', artists: ['Artist A'], image_url: 'https://img/1.jpg' }, changed_at: '2026-04-29T10:00:00Z' },
      ],
    },
    {
      date: '2026-04-28',
      events: [
        { type: 'removed', album: { service_id: 'a2', name: 'Old Album', artists: ['Artist B'], image_url: 'https://img/2.jpg' }, changed_at: '2026-04-28T10:00:00Z' },
      ],
    },
    {
      date: '2026-04-27',
      events: [
        { type: 'bounced', album: { service_id: 'a3', name: 'Tried Album', artists: ['Artist C'], image_url: 'https://img/3.jpg' }, changed_at: '2026-04-27T10:00:00Z' },
      ],
    },
  ],
}

const historyData = {
  days: [
    {
      date: '2026-04-16',
      plays: [
        { album: { service_id: 'h1', name: 'Played Album', artists: ['History Artist'], image_url: 'https://img/h1.jpg' }, played_at: '2026-04-16T15:30:00Z' },
        { album: { service_id: 'h2', name: 'Another Play', artists: ['Other Artist'], image_url: 'https://img/h2.jpg' }, played_at: '2026-04-16T10:00:00Z' },
      ],
    },
  ],
  has_more: false,
  next_cursor: null,
}

const statsData = {
  period_days: 30,
  top_albums: [
    { album: { service_id: 's1', name: 'Top Album One', artists: ['Stats Artist'], image_url: 'https://img/s1.jpg' }, play_count: 42 },
    { album: { service_id: 's2', name: 'Top Album Two', artists: ['Another Stats Artist'], image_url: 'https://img/s2.jpg' }, play_count: 30 },
  ],
  top_artists: [
    { artist: 'Popular Artist', play_count: 55, image_url: 'https://img/popular.jpg' },
    { artist: 'Second Artist', play_count: 33, image_url: null },
  ],
}

function mockFetchForAllEndpoints() {
  global.fetch = vi.fn((url) => {
    if (url.includes('/digest/changelog')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(changelogData) })
    }
    if (url.includes('/digest/history')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(historyData) })
    }
    if (url.includes('/digest/stats')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(statsData) })
    }
    return Promise.resolve({ ok: false, status: 404 })
  })
}

describe('DigestView', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useIsMobile.mockReturnValue(false)
    mockFetchForAllEndpoints()
    // The fixtures are from 2026; pin "now" there so dates show without a year.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-05-01T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    delete global.fetch
  })

  it('marks its three views for the tour, as columns or tabs (#391)', () => {
    useIsMobile.mockReturnValue(false)
    const { unmount } = render(<DigestView onPlay={() => {}} />)
    expect(document.querySelector('[data-tour="digest-tabs"]')).toHaveTextContent('Library Changes')
    unmount()
    useIsMobile.mockReturnValue(true)
    render(<DigestView onPlay={() => {}} />)
    expect(document.querySelector('[data-tour="digest-tabs"]')).toHaveAttribute('role', 'tablist')
  })

  it('renders all three columns on wide viewport', async () => {
    useIsMobile.mockReturnValue(false)
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Library Changes')).toBeInTheDocument()
      expect(screen.getByText('Listening History')).toBeInTheDocument()
      expect(screen.getByText('Monthly Stats')).toBeInTheDocument()
    })
  })

  it('renders tab switcher on narrow viewport', async () => {
    useIsMobile.mockReturnValue(true)
    const user = userEvent.setup()
    render(<DigestView onPlay={() => {}} />)

    // Tab buttons should be visible
    expect(screen.getByRole('tab', { name: /changes/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /history/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /stats/i })).toBeInTheDocument()

    // Default tab is changes
    await waitFor(() => {
      expect(screen.getByText('New Album')).toBeInTheDocument()
    })

    // Switch to history tab
    await user.click(screen.getByRole('tab', { name: /history/i }))
    await waitFor(() => {
      expect(screen.getByText('Played Album')).toBeInTheDocument()
    })

    // Switch to stats tab
    await user.click(screen.getByRole('tab', { name: /stats/i }))
    await waitFor(() => {
      expect(screen.getByText('Top Albums')).toBeInTheDocument()
    })
  })

  it('swiping left switches to the next sub-tab on narrow viewport (#326)', async () => {
    useIsMobile.mockReturnValue(true)
    render(<DigestView onPlay={() => {}} />)
    const album = await screen.findByText('New Album')
    swipeToPage(album, 1)
    await waitFor(() => expect(screen.getByRole('tab', { name: /history/i })).toHaveAttribute('aria-selected', 'true'))
  })

  it('does not repeat the selected tab as a heading on narrow viewport', async () => {
    useIsMobile.mockReturnValue(true)
    const user = userEvent.setup()
    render(<DigestView onPlay={() => {}} />)

    await waitFor(() => expect(screen.getByText('New Album')).toBeInTheDocument())
    expect(screen.queryByText('Library Changes')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /history/i }))
    await waitFor(() => expect(screen.getByText('Played Album')).toBeInTheDocument())
    expect(screen.queryByText('Listening History')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /stats/i }))
    await waitFor(() => expect(screen.getByText('Top Albums')).toBeInTheDocument())
    expect(screen.queryByText('Monthly Stats')).not.toBeInTheDocument()
    expect(screen.getByText('Top Artists')).toBeInTheDocument()
  })

  it('uses darker green and red for the badges in light mode, so they read on grey', async () => {
    render(<DigestView onPlay={() => {}} />)
    const plus = await screen.findByText('+')
    expect(plus.className).toContain('[@media(prefers-color-scheme:light)]:text-green-700')
    expect(screen.getByText('\u2212').className).toContain('[@media(prefers-color-scheme:light)]:text-red-700')
  })

  it('renders change events grouped by date with type badges', async () => {
    // The fixture days are in 2026: read them as this year's (from 2027 on
    // the headings would switch to the earlier-year format).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 4, 1, 12))
    onTestFinished(() => vi.useRealTimers())
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Wed, Apr 29')).toBeInTheDocument()
      expect(screen.getByText('Tue, Apr 28')).toBeInTheDocument()
      expect(screen.getByText('Mon, Apr 27')).toBeInTheDocument()
      expect(screen.getByText('New Album')).toBeInTheDocument()
      expect(screen.getByText('Old Album')).toBeInTheDocument()
      expect(screen.getByText('Tried Album')).toBeInTheDocument()
      expect(screen.getByText('+')).toBeInTheDocument()
      expect(screen.getByText('\u2212')).toBeInTheDocument()
      expect(screen.getByText('\u00b1')).toBeInTheDocument()
      expect(screen.queryByText('\u2195')).not.toBeInTheDocument()
    })
  })

  it('marks each changed album as played, tagged and in rotation, or not (#469)', async () => {
    render(<DigestView onPlay={() => {}}
      listenCounts={{ a1: 2 }}
      albumCollectionMap={{ a1: ['t1'], a3: ['t2'] }}
      rotationMap={{ a1: 'core' }} />)
    const row = (name) => screen.getByText(name).closest('[data-curation]')
    await screen.findByText('New Album')
    const marks = (name) => [...row(name).querySelectorAll('[data-mark]')].map(m => `${m.dataset.mark}:${m.dataset.on}`)
    expect(marks('New Album')).toEqual(['played:true', 'rotation:true', 'tagged:true'])
    expect(marks('Old Album')).toEqual(['played:false', 'rotation:false', 'tagged:false'])
    expect(marks('Tried Album')).toEqual(['played:false', 'rotation:false', 'tagged:true'])
    // The level's own symbol stands in the rotation slot.
    expect(row('New Album').querySelector('[data-rotation-symbol="core"]')).not.toBeNull()
    expect(row('New Album').querySelector('[aria-label="Played, in rotation, tagged"]')).not.toBeNull()
    expect(row('Old Album').querySelector('[aria-label="Not played, no rotation, not tagged"]')).not.toBeNull()
  })

  it('shows the day only, no time of day, on library changes (#469)', async () => {
    render(<DigestView onPlay={() => {}} />)
    const row = (await screen.findByText('New Album')).closest('[data-curation]')
    expect(row.textContent).not.toMatch(/\d:\d\d\s?(AM|PM)/)
  })

  it('shows every album unmarked while the curation data has not loaded (#469)', async () => {
    render(<DigestView onPlay={() => {}} />)
    await screen.findByText('New Album')
    const on = screen.getByText('New Album').closest('[data-curation]').querySelectorAll('[data-on="true"]')
    expect(on).toHaveLength(0)
  })

  it('renders listening history grouped by day', async () => {
    // The fixture days are in 2026: read them as this year's (from 2027 on
    // the headings would switch to the earlier-year format).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 4, 1, 12))
    onTestFinished(() => vi.useRealTimers())
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Thu, Apr 16')).toBeInTheDocument()
      expect(screen.getByText('Played Album')).toBeInTheDocument()
      expect(screen.getByText('Another Play')).toBeInTheDocument()
    })
  })

  it('shows untracked listening as a dashed line with its time span (#424)', async () => {
    const withGap = { ...historyData, gaps: [{ start: '2026-04-16T11:00:00Z', end: '2026-04-16T14:00:00Z' }] }
    global.fetch = vi.fn((url) => Promise.resolve({ ok: true, json: () => Promise.resolve(
      url.includes('/digest/history') ? withGap : url.includes('/digest/stats') ? statsData : changelogData) }))
    render(<DigestView onPlay={() => {}} />)
    const gap = await screen.findByTestId('history-gap')
    const fmt = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    expect(gap).toHaveTextContent(`${fmt('2026-04-16T11:00:00Z')} – ${fmt('2026-04-16T14:00:00Z')}`)
    expect(gap.querySelectorAll('.border-dashed')).toHaveLength(2)
  })

  it('names both days when a gap runs into another day (#475)', async () => {
    const withGap = { ...historyData, gaps: [{ start: '2026-04-13T23:01:00Z', end: '2026-04-15T17:35:00Z' }] }
    global.fetch = vi.fn((url) => Promise.resolve({ ok: true, json: () => Promise.resolve(
      url.includes('/digest/history') ? withGap : url.includes('/digest/stats') ? statsData : changelogData) }))
    render(<DigestView onPlay={() => {}} />)
    const gap = await screen.findByTestId('history-gap')
    const day = iso => new Date(iso).toLocaleDateString('en-US', { weekday: 'short' })
    const fmt = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    expect(gap).toHaveTextContent(`${day('2026-04-13T23:01:00Z')} ${fmt('2026-04-13T23:01:00Z')} – ${day('2026-04-15T17:35:00Z')} ${fmt('2026-04-15T17:35:00Z')}`)
  })

  it('renders artist profile images in top artists', async () => {
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      const img = screen.getByAltText('Popular Artist')
      expect(img).toBeInTheDocument()
      expect(img.src).toContain('https://img/popular.jpg')
      expect(img.className).toContain('rounded-full')
    })
  })

  it('renders letter fallback when artist has no image', async () => {
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.queryByAltText('Second Artist')).not.toBeInTheDocument()
    })
  })

  it('desktop columns have bottom padding and hidden scrollbars', async () => {
    useIsMobile.mockReturnValue(false)
    const { container } = render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Library Changes')).toBeInTheDocument()
    })
    const columns = container.querySelectorAll('.overflow-y-auto')
    expect(columns.length).toBe(3)
    columns.forEach(col => {
      expect(col.className).toContain('pb-20')
      expect(col.className).toContain('prompt-row-scroll')
    })
  })

  it('renders stats with top albums and artists', async () => {
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Top Albums')).toBeInTheDocument()
      expect(screen.getByText('Top Artists')).toBeInTheDocument()
      expect(screen.getByText('Top Album One')).toBeInTheDocument()
      expect(screen.getByText('Top Album Two')).toBeInTheDocument()
      expect(screen.getByText('Popular Artist')).toBeInTheDocument()
      expect(screen.getByText('Second Artist')).toBeInTheDocument()
      expect(screen.getByText('42')).toBeInTheDocument()
      expect(screen.getByText('55')).toBeInTheDocument()
    })
  })
})

describe('DigestView — lazy rendering', () => {
  let unstub

  beforeEach(() => {
    vi.restoreAllMocks()
    useIsMobile.mockReturnValue(false)
    unstub = stubLayout({ viewport: 768, row: 48 })
  })

  afterEach(() => {
    unstub()
    delete global.fetch
  })

  it('renders only the change events near the viewport (#248)', async () => {
    const manyEvents = Array.from({ length: 400 }, (_, i) => ({
      type: 'added',
      album: { service_id: `ce${i}`, name: `Change Album ${i}`, artists: ['Artist'], image_url: `https://img/ce${i}.jpg` },
      changed_at: `2026-04-29T${String(i % 24).padStart(2, '0')}:00:00Z`,
    }))
    const largeChangelog = { days: [{ date: '2026-04-29', events: manyEvents }] }
    global.fetch = vi.fn((url) => {
      if (url.includes('/digest/changelog')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(largeChangelog) })
      }
      if (url.includes('/digest/history')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(historyData) })
      }
      if (url.includes('/digest/stats')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(statsData) })
      }
      return Promise.resolve({ ok: false })
    })

    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Change Album 0')).toBeInTheDocument()
    })
    expect(screen.queryByText('Change Album 399')).not.toBeInTheDocument()
    expect(screen.getAllByText(/^Change Album /).length).toBeLessThan(60)
  })

  it('renders only the history plays near the viewport (#248)', async () => {
    const manyPlays = Array.from({ length: 400 }, (_, i) => ({
      album: { service_id: `hp${i}`, name: `History Album ${i}`, artists: ['Artist'], image_url: `https://img/hp${i}.jpg` },
      played_at: `2026-04-16T${String(i % 24).padStart(2, '0')}:00:00Z`,
    }))
    const largeHistory = { days: [{ date: '2026-04-16', plays: manyPlays }], has_more: false, next_cursor: null }
    global.fetch = vi.fn((url) => {
      if (url.includes('/digest/changelog')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(changelogData) })
      }
      if (url.includes('/digest/history')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(largeHistory) })
      }
      if (url.includes('/digest/stats')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(statsData) })
      }
      return Promise.resolve({ ok: false })
    })

    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('History Album 0')).toBeInTheDocument()
    })
    expect(screen.queryByText('History Album 399')).not.toBeInTheDocument()
    expect(screen.getAllByText(/^History Album /).length).toBeLessThan(60)
  })
})

describe('DigestView — album details entry points', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useIsMobile.mockReturnValue(false)
    mockFetchForAllEndpoints()
  })
  afterEach(() => { delete global.fetch })

  it.each([
    ['Changes', 'New Album', 'a1'],
    ['History', 'Played Album', 'h1'],
    ['Top albums', 'Top Album One', 's1'],
  ])('%s row: tapping opens the album page without playing', async (_section, name, id) => {
    const onPlay = vi.fn()
    const onOpenAlbum = vi.fn()
    render(<DigestView onPlay={onPlay} onOpenAlbum={onOpenAlbum} />)
    await userEvent.click(await screen.findByText(name))
    expect(onOpenAlbum).toHaveBeenCalledWith(id, expect.objectContaining({ name }))
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('rows have no ⓘ button', async () => {
    render(<DigestView onPlay={vi.fn()} onOpenAlbum={vi.fn()} />)
    await screen.findByText('Played Album')
    expect(screen.queryByText('ⓘ')).toBeNull()
  })

  it.each([['New Album'], ['Played Album'], ['Top Album One']])('%s row tints while pressed (#287)', async name => {
    render(<DigestView onPlay={vi.fn()} onOpenAlbum={vi.fn()} />)
    const row = (await screen.findByText(name)).closest('.cursor-pointer')
    expect(row.className).toContain('active:bg-selected')
  })
})

describe('DigestView failures (#236)', () => {
  it('shows friendly errors with a retry per section', async () => {
    let fail = true
    global.fetch = vi.fn((url) => {
      if (fail) return Promise.resolve(new Response(JSON.stringify({ code: 'server_error' }), { status: 500 }))
      if (url.includes('/digest/changelog')) return Promise.resolve({ ok: true, json: () => Promise.resolve(changelogData) })
      if (url.includes('/digest/history')) return Promise.resolve({ ok: true, json: () => Promise.resolve(historyData) })
      if (url.includes('/digest/stats')) return Promise.resolve({ ok: true, json: () => Promise.resolve(statsData) })
      return Promise.resolve({ ok: false })
    })
    render(<DigestView onPlay={() => {}} />)
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0))
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument()
    fail = false
    for (const b of screen.getAllByRole('button', { name: 'Try again' })) await userEvent.click(b)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument())
  })
})

describe('DigestView tab switching (#295)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mockFetchForAllEndpoints()
  })

  it('keeps each phone sub-tab as it was when switching back, without loading again', async () => {
    useIsMobile.mockReturnValue(true)
    const user = userEvent.setup()
    render(<DigestView onPlay={() => {}} />)
    const firstRow = await screen.findByText(changelogData.days[0].events[0].album.name)
    await user.click(screen.getByRole('tab', { name: /history/i }))
    await screen.findByText('Played Album')
    await user.click(screen.getByRole('tab', { name: /changes/i }))
    expect(screen.queryByTestId('digest-loading')).not.toBeInTheDocument()
    expect(screen.getByText(changelogData.days[0].events[0].album.name)).toBe(firstRow)
    expect(global.fetch.mock.calls.filter(([url]) => url.includes('/digest/changelog')).length).toBe(1)
  })

  it('refreshes quietly when its tab is opened again', async () => {
    useIsMobile.mockReturnValue(true)
    const { rerender } = render(<DigestView onPlay={() => {}} active />)
    await screen.findByText(changelogData.days[0].events[0].album.name)
    rerender(<DigestView onPlay={() => {}} active={false} />)
    rerender(<DigestView onPlay={() => {}} active />)
    expect(screen.queryByTestId('digest-loading')).not.toBeInTheDocument()
    expect(screen.getByText(changelogData.days[0].events[0].album.name)).toBeInTheDocument()
    await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => url.includes('/digest/changelog')).length).toBe(2))
  })
})

describe('DigestView warm-up (#295)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mockFetchForAllEndpoints()
  })

  it('loads its data while built hidden, so the first open shows it at once', async () => {
    useIsMobile.mockReturnValue(true)
    const { rerender } = render(<DigestView onPlay={() => {}} active={false} />)
    await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.includes('/digest/changelog'))).toBe(true))
    await screen.findByText('New Album')
    rerender(<DigestView onPlay={() => {}} active />)
    expect(screen.queryByTestId('digest-loading')).not.toBeInTheDocument()
    expect(screen.getByText('New Album')).toBeInTheDocument()
  })
})

describe('DigestView with partial data (#295)', () => {
  it('does not crash when stats come back without lists', async () => {
    useIsMobile.mockReturnValue(false)
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }))
    render(<DigestView onPlay={() => {}} />)
    expect(await screen.findByText('Top Albums')).toBeInTheDocument()
  })
})


describe('DigestView loading (#314)', () => {
  it('shows placeholder rows while loading, not a "Loading..." line', () => {
    useIsMobile.mockReturnValue(true)
    global.fetch = vi.fn(() => new Promise(() => {}))
    render(<DigestView onPlay={() => {}} />)
    expect(screen.getByTestId('digest-loading')).toBeInTheDocument()
    expect(screen.queryByText(/loading/i)).toBeNull()
  })
})

describe('DigestView missing covers (#314)', () => {
  it('keeps a cover placeholder when an album has no art, so rows line up', async () => {
    useIsMobile.mockReturnValue(true)
    global.fetch = vi.fn((url) => Promise.resolve({ ok: true, json: () => Promise.resolve(
      url.includes('changelog')
        ? { days: [{ date: '2026-04-29', events: [{ type: 'added', album: { service_id: 'nc', name: 'No Art', artists: ['X'], image_url: null }, changed_at: '2026-04-29T10:00:00Z' }] }] }
        : { days: [], has_more: false, next_cursor: null, top_albums: [], top_artists: [] },
    ) }))
    render(<DigestView onPlay={() => {}} />)
    await screen.findByText('No Art')
    expect(screen.getAllByTestId('no-cover').length).toBe(1)
  })
})
