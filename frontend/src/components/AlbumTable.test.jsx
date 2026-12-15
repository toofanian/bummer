import { render, screen, act, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumTable from './AlbumTable'
import { useIsMobile } from '../hooks/useIsMobile'
import { stubLayout } from '../test/layout'
import { resetSavedScrollPositions } from '../hooks/useVirtualRows'

vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: vi.fn().mockReturnValue(false) }))

const ALBUMS = [
  {
    service_id: 'id1',
    name: 'Love Deluxe',
    artists: ['Sade'],
    release_date: '1992-09-14',
    total_tracks: 8,
    image_url: 'https://example.com/cover1.jpg',
    added_at: '2021-03-15T00:00:00Z',
  },
  {
    service_id: 'id2',
    name: 'Room On Fire',
    artists: ['The Strokes'],
    release_date: '2003-10-28',
    total_tracks: 11,
    image_url: 'https://example.com/cover2.jpg',
    added_at: '2020-07-04T00:00:00Z',
  },
]

const COLLECTIONS = [
  { id: 'col-1', name: 'Road trip' },
  { id: 'col-2', name: '90s classics' },
]

// Sort choice persists in localStorage (#7); keep tests independent.
beforeEach(() => localStorage.clear())

describe('AlbumTable', () => {
  it('renders column headers', () => {
    render(<AlbumTable albums={ALBUMS} />)

    expect(screen.getByRole('columnheader', { name: /album/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /artist/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /year/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /date added/i })).toBeInTheDocument()
  })

  it('renders one row per album', () => {
    render(<AlbumTable albums={ALBUMS} />)

    expect(screen.getAllByRole('row')).toHaveLength(ALBUMS.length + 1) // +1 for header row
  })

  it('renders album name and artist in each row', () => {
    render(<AlbumTable albums={ALBUMS} />)

    expect(screen.getByText('Love Deluxe')).toBeInTheDocument()
    expect(screen.getByText('Sade')).toBeInTheDocument()
    expect(screen.getByText('Room On Fire')).toBeInTheDocument()
    expect(screen.getByText('The Strokes')).toBeInTheDocument()
  })

  it('shows release year not full date', () => {
    render(<AlbumTable albums={ALBUMS} />)

    expect(screen.getByText('1992')).toBeInTheDocument()
    expect(screen.getByText('2003')).toBeInTheDocument()
    expect(screen.queryByText('1992-09-14')).not.toBeInTheDocument()
  })

  it('formats date added as a readable date', () => {
    render(<AlbumTable albums={ALBUMS} />)

    expect(screen.getByText('Mar 15, 2021')).toBeInTheDocument()
    expect(screen.getByText('Jul 4, 2020')).toBeInTheDocument()
  })

  it('shows loading state', () => {
    render(<AlbumTable albums={[]} loading={true} />)

    expect(screen.getByText(/loading/i)).toBeInTheDocument()
  })

  it('shows empty state when no albums', () => {
    render(<AlbumTable albums={[]} loading={false} />)

    expect(screen.getByText(/no albums/i)).toBeInTheDocument()
  })

  it('sorts by album name ascending when header is clicked', async () => {
    render(<AlbumTable albums={ALBUMS} />)

    await userEvent.click(screen.getByRole('columnheader', { name: /album/i }))

    const rows = screen.getAllByRole('row').slice(1) // skip header
    expect(rows[0]).toHaveTextContent('Love Deluxe')
    expect(rows[1]).toHaveTextContent('Room On Fire')
  })

  it('sorts by album name descending on second click', async () => {
    render(<AlbumTable albums={ALBUMS} />)

    const header = screen.getByRole('columnheader', { name: /album/i })
    await userEvent.click(header)
    await userEvent.click(header)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Room On Fire')
    expect(rows[1]).toHaveTextContent('Love Deluxe')
  })

  it('does not render a Tier column', () => {
    render(<AlbumTable albums={ALBUMS} />)
    expect(screen.queryByRole('columnheader', { name: /tier/i })).not.toBeInTheDocument()
  })

  it('renders album art image for each row', () => {
    render(<AlbumTable albums={ALBUMS} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(ALBUMS.length)
    expect(images[0]).toHaveAttribute('src', 'https://example.com/cover1.jpg')
  })

  it('renders a placeholder when image_url is null', () => {
    const albumsNoArt = [{ ...ALBUMS[0], image_url: null }]
    render(<AlbumTable albums={albumsNoArt} />)
    expect(screen.getByRole('img')).toHaveAttribute('alt', 'No cover')
  })

  // --- Track expansion ---

  it('renders an expand button for each row', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    expect(screen.getAllByRole('button', { name: /expand/i })).toHaveLength(ALBUMS.length)
  })

  it('expand button has a font-size of at least 20px so the arrow is clearly visible', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    const btn = screen.getAllByRole('button', { name: /expand/i })[0]
    const fontSize = parseInt(btn.style.fontSize, 10)
    expect(fontSize).toBeGreaterThanOrEqual(20)
  })

  it('calls onFetchTracks with service_id when expand is clicked', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([])
    render(<AlbumTable albums={ALBUMS} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getAllByRole('button', { name: /expand/i })[0])

    expect(onFetchTracks).toHaveBeenCalledWith('id1')
  })

  it('shows tracks after expansion', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
      { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={ALBUMS} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getAllByRole('button', { name: /expand/i })[0])

    expect(await screen.findByText('No Ordinary Love')).toBeInTheDocument()
    expect(await screen.findByText('Feel No Pain')).toBeInTheDocument()
    expect(await screen.findByText('4:25')).toBeInTheDocument()
  })

  it('collapses tracks on second click', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ])
    render(<AlbumTable albums={ALBUMS} onFetchTracks={onFetchTracks} />)

    const btn = screen.getAllByRole('button', { name: /expand/i })[0]
    await userEvent.click(btn)
    await screen.findByText('No Ordinary Love')

    await userEvent.click(screen.getAllByRole('button', { name: /collapse/i })[0])

    expect(screen.queryByText('No Ordinary Love')).not.toBeInTheDocument()
  })

  // --- Expand icon visual fix: chevron, not triangle ---

  it('expand button does not use a solid triangle play-like character', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    const btn = screen.getAllByRole('button', { name: /expand/i })[0]
    // Must NOT use ▶ (solid right-pointing triangle = play icon)
    expect(btn.textContent).not.toBe('▶')
  })

  it('expanded row collapse button does not use a solid down-triangle', () => {
    // The expand-btn should contain a span with class expand-chevron for CSS rotation
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    const btn = screen.getAllByRole('button', { name: /expand/i })[0]
    expect(btn).toHaveClass('expand-btn')
    // The inner element (span) should have class expand-chevron for CSS rotation
    expect(btn.querySelector('.expand-chevron')).not.toBeNull()
  })

  it('expanded row has rotate class on expand-chevron when expanded', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ])
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    const btn = screen.getByRole('button', { name: /expand/i })
    const chevron = btn.querySelector('.expand-chevron')
    expect(chevron).not.toHaveClass('expanded')

    await userEvent.click(btn)
    await screen.findByText('No Ordinary Love')

    expect(btn.querySelector('.expand-chevron')).toHaveClass('expanded')
  })

  // --- Per-track play button ---

  it('does not render track play buttons when onPlayTrack is not provided', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    expect(screen.queryByRole('button', { name: /play track/i })).not.toBeInTheDocument()
  })

  // --- Play button column removed; single-click to play ---

  it('does not render a play button column in the album rows', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} />)
    // The old play column had buttons with aria-label "Play" or "Pause"
    // These should no longer exist as dedicated column buttons
    expect(screen.queryByRole('button', { name: /^play$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^pause$/i })).not.toBeInTheDocument()
  })

  it('clicking an album row calls onPlay with that album service_id', async () => {
    const onPlay = vi.fn().mockResolvedValue(null)
    render(<AlbumTable albums={ALBUMS} onPlay={onPlay} onFetchTracks={() => {}} />)

    const rows = screen.getAllByRole('row').slice(1) // skip header
    await userEvent.dblClick(rows[0])

    expect(onPlay).toHaveBeenCalledWith('id1')
  })

  it('clicking an album row does not call onPlay when onPlay is not provided', async () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    const rows = screen.getAllByRole('row').slice(1)
    // Should not throw; onPlay is undefined
    await userEvent.click(rows[0])
    // No assertion needed — just verify no crash
  })

  it('clicking a track row calls onPlayTrack with track URI', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    const onPlayTrack = vi.fn()
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} onPlayTrack={onPlayTrack} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRow = screen.getAllByRole('row').find(r => r.classList.contains('track-row'))
    await userEvent.click(trackRow)

    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:tid1', 'spotify:album:id1')
  })

  // --- Now playing row indicator ---

  it('shows a now-playing indicator on the album row when playingId matches', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" />)
    const rows = screen.getAllByRole('row').slice(1)
    // The playing row has a 'now-playing' class on the <tr> for CSS waveform animation
    expect(rows[0].classList.contains('now-playing')).toBe(true)
  })

  it('does not show a now-playing indicator on non-playing rows', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" />)
    const rows = screen.getAllByRole('row').slice(1)
    // rows[1] is "Room On Fire" — not playing
    expect(rows[1].querySelector('.now-playing-badge')).toBeNull()
  })

  it('shows no now-playing indicator when playingId is null', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId={null} />)
    const rows = screen.getAllByRole('row').slice(1)
    rows.forEach(row => {
      expect(row.querySelector('.now-playing-badge')).toBeNull()
    })
  })

  it('shows now-playing indicator on track row when playingTrackId matches', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
      { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(
      <AlbumTable
        albums={[ALBUMS[0]]}
        onFetchTracks={onFetchTracks}
        onPlayTrack={() => {}}
        playingTrackId="tid1"
      />
    )

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRows = screen.getAllByRole('row').filter(r => r.classList.contains('track-row'))
    expect(trackRows[0].querySelector('.now-playing-indicator')).not.toBeNull()
    expect(trackRows[1].querySelector('.now-playing-indicator')).toBeNull()
  })

  // --- Keyboard navigation ---

  it('album rows have tabIndex=0 so they are focusable', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} onPlay={() => {}} />)
    const rows = screen.getAllByRole('row').slice(1) // skip header
    rows.forEach(row => {
      expect(row).toHaveAttribute('tabindex', '0')
    })
  })

  it('focused album row has a visible focus style (focus-visible class or outline)', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} onPlay={() => {}} />)
    const row = screen.getAllByRole('row')[1]
    // The row should have the album-row class which carries CSS focus styling
    expect(row).toHaveClass('album-row')
  })

  it('pressing ArrowRight on a focused album row expands it', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ])
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    const row = screen.getAllByRole('row')[1] // first album row
    row.focus()
    await userEvent.keyboard('{ArrowRight}')

    expect(await screen.findByText('No Ordinary Love')).toBeInTheDocument()
  })

  it('pressing ArrowLeft on a focused expanded album row collapses it', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ])
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    const row = screen.getAllByRole('row')[1]
    row.focus()
    await userEvent.keyboard('{ArrowRight}')
    await screen.findByText('No Ordinary Love')

    await userEvent.keyboard('{ArrowLeft}')

    expect(screen.queryByText('No Ordinary Love')).not.toBeInTheDocument()
  })

  it('pressing Enter on a focused album row calls onPlay', async () => {
    const onPlay = vi.fn().mockResolvedValue(null)
    render(<AlbumTable albums={[ALBUMS[0]]} onPlay={onPlay} onFetchTracks={() => {}} />)

    const row = screen.getAllByRole('row')[1]
    row.focus()
    await userEvent.keyboard('{Enter}')

    expect(onPlay).toHaveBeenCalledWith('id1')
  })

  it('pressing Escape on a focused album row blurs it', async () => {
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={() => {}} />)

    const row = screen.getAllByRole('row')[1]
    row.focus()
    expect(document.activeElement).toBe(row)

    await userEvent.keyboard('{Escape}')

    expect(document.activeElement).not.toBe(row)
  })

  it('track rows have tabIndex=0 so they are focusable', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
      { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} onPlayTrack={() => {}} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRows = screen.getAllByRole('row').filter(r => r.classList.contains('track-row'))
    trackRows.forEach(row => {
      expect(row).toHaveAttribute('tabindex', '0')
    })
  })

  it('pressing Enter on a focused track row calls onPlayTrack', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    const onPlayTrack = vi.fn()
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} onPlayTrack={onPlayTrack} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRow = screen.getAllByRole('row').find(r => r.classList.contains('track-row'))
    trackRow.focus()
    await userEvent.keyboard('{Enter}')

    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:tid1', 'spotify:album:id1')
  })

  it('pressing Escape on a focused track row blurs it', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} onPlayTrack={() => {}} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRow = screen.getAllByRole('row').find(r => r.classList.contains('track-row'))
    trackRow.focus()
    expect(document.activeElement).toBe(trackRow)

    await userEvent.keyboard('{Escape}')

    expect(document.activeElement).not.toBe(trackRow)
  })

  // --- Track list header and artists column ---

  it('renders a header row inside the expanded section with Name, Artists, Duration labels', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1', artists: ['Sade'] },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.getByText('Artists')).toBeInTheDocument()
    expect(screen.getByText('Duration')).toBeInTheDocument()
  })

  it('renders artists cell with artist names in track rows', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1', artists: ['Sade', 'Extra Artist'] },
      { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2', artists: ['Sade'] },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    expect(screen.getByText('Sade, Extra Artist')).toBeInTheDocument()
    expect(screen.getAllByText('Sade')).toHaveLength(2) // one in album row, one in track row
  })

  it('renders artists cell gracefully when artists is missing from track', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(<AlbumTable albums={[ALBUMS[0]]} onFetchTracks={onFetchTracks} />)

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    // Should not throw; artists cell renders empty string
    const trackRows = screen.getAllByRole('row').filter(r => r.classList.contains('track-row'))
    expect(trackRows).toHaveLength(1)
  })

  it('highlights the currently playing track row with now-playing background when expanded', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1', artists: ['Sade'] },
      { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2', artists: ['Sade'] },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(
      <AlbumTable
        albums={[ALBUMS[0]]}
        onFetchTracks={onFetchTracks}
        onPlayTrack={() => {}}
        playingId="id1"
        playingTrackName="No Ordinary Love"
      />
    )

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRows = screen.getAllByRole('row').filter(r => r.classList.contains('track-row'))
    // The active track row should have the now-playing class
    expect(trackRows[0].classList.contains('now-playing')).toBe(true)
    // The non-active track row should not
    expect(trackRows[1].classList.contains('now-playing')).toBe(false)
  })

  // reset mobile mock to desktop after each test in this describe block
  afterEach(() => useIsMobile.mockReturnValue(false))

  // --- Playing album row equalizer indicator ---

  it('keeps the album art visible on the playing row and adds a badge over it (desktop)', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" />)
    const rows = screen.getAllByRole('row').slice(1)
    const artCell = rows[0].querySelectorAll('td')[1]
    expect(artCell.querySelector('img')).toHaveAttribute('src', ALBUMS[0].image_url)
    expect(artCell.querySelector('.now-playing-badge')).not.toBeNull()
    expect(artCell.querySelector('.now-playing-art')).not.toBeNull()
    // Non-playing row: art, no badge, no ring
    expect(rows[1].querySelector('img')).not.toBeNull()
    expect(rows[1].querySelector('.now-playing-badge')).toBeNull()
    expect(rows[1].querySelector('.now-playing-art')).toBeNull()
  })

  it('art cell has no text content or ellipsis that could render a stray "."', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" />)
    const artCell = screen.getAllByRole('row')[1].querySelectorAll('td')[1]
    expect(artCell.textContent).toBe('')
    expect(artCell).not.toHaveClass('text-ellipsis')
  })

  it('shows the playing album title in the accent color', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" />)
    expect(screen.getByText('Love Deluxe')).toHaveClass('text-accent')
    expect(screen.getByText('Room On Fire')).not.toHaveClass('text-accent')
  })

  it('shows a static (paused) badge when playback is paused', () => {
    render(<AlbumTable albums={ALBUMS} onPlay={() => {}} playingId="id1" playbackPaused />)
    const row = screen.getAllByRole('row')[1]
    expect(row).toHaveClass('now-playing')
    expect(row.querySelector('.now-playing-badge')).toHaveClass('is-paused')
  })

  // --- Expand icon uses chevron characters, not › ---

  it('expand button uses ▸ character instead of ›', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} />)
    const btn = screen.getAllByRole('button', { name: /expand/i })[0]
    const chevron = btn.querySelector('.expand-chevron')
    expect(chevron.textContent).toBe('▸')
    expect(chevron.textContent).not.toBe('›')
  })

  // --- Focus highlight is visible (not just outline:none) ---

  it('album-row class is present for CSS focus styling with visible indicator', () => {
    render(<AlbumTable albums={ALBUMS} onFetchTracks={() => {}} onPlay={() => {}} />)
    const row = screen.getAllByRole('row')[1]
    expect(row).toHaveClass('album-row')
    // Verify the row has tabIndex for keyboard focusability
    expect(row).toHaveAttribute('tabindex', '0')
  })

  it('now-playing indicator on an active track row contains .eq-bar elements and not a music note emoji', async () => {
    const tracks = [
      { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1', artists: ['Sade'] },
    ]
    const onFetchTracks = vi.fn().mockResolvedValue(tracks)
    render(
      <AlbumTable
        albums={[ALBUMS[0]]}
        onFetchTracks={onFetchTracks}
        onPlayTrack={() => {}}
        playingTrackId="tid1"
      />
    )

    await userEvent.click(screen.getByRole('button', { name: /expand/i }))
    await screen.findByText('No Ordinary Love')

    const trackRows = screen.getAllByRole('row').filter(r => r.classList.contains('track-row'))
    const indicator = trackRows[0].querySelector('.now-playing-indicator')
    expect(indicator).not.toBeNull()
    expect(indicator.querySelectorAll('.eq-bar')).toHaveLength(3)
    expect(indicator.textContent).not.toContain('♫')
  })
})

describe('AlbumTable mobile card list', () => {
  beforeEach(() => useIsMobile.mockReturnValue(true))
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('keeps the cover unobscured on the playing card and adds a badge (#220)', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" />)
    const card = screen.getByTestId('album-card-id1')
    expect(card).toHaveClass('now-playing')
    expect(card.querySelector('img')).toHaveAttribute('src', ALBUMS[0].image_url)
    expect(card.querySelector('.bg-black\\/50')).toBeNull()
    expect(card.querySelector('.now-playing-art')).not.toBeNull()
    expect(card.querySelector('.now-playing-badge')).not.toBeNull()
    expect(screen.getByText('Love Deluxe')).toHaveClass('text-accent')
    expect(screen.getByTestId('album-card-id2').querySelector('.now-playing-badge')).toBeNull()
  })

  it('shows the current track name as a second line on the playing card', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" playingTrackName="Cherish the Day" />)
    const card = screen.getByTestId('album-card-id1')
    expect(card).toHaveTextContent('Cherish the Day')
    expect(screen.getByTestId('album-card-id2')).not.toHaveTextContent('Cherish the Day')
  })

  it('shows a paused badge on the playing card when playback is paused', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" playbackPaused />)
    expect(screen.getByTestId('album-card-id1').querySelector('.now-playing-badge')).toHaveClass('is-paused')
  })

  it('renders a card list instead of a table on mobile', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} />)
    expect(document.querySelector('.album-card-list')).toBeInTheDocument()
    expect(document.querySelector('table')).not.toBeInTheDocument()
  })

  it('renders one card per album', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} />)
    expect(document.querySelectorAll('.album-card')).toHaveLength(ALBUMS.length)
  })

  it('shows album name and artist in each card', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} />)
    expect(screen.getByText('Love Deluxe')).toBeInTheDocument()
    expect(screen.getByText('Sade')).toBeInTheDocument()
    expect(screen.getByText('Room On Fire')).toBeInTheDocument()
    expect(screen.getByText('The Strokes')).toBeInTheDocument()
  })

  it('tapping a card calls onPlay with the album service_id', () => {
    const onPlay = vi.fn()
    render(<AlbumTable albums={ALBUMS} loading={false} onPlay={onPlay} />)
    const card = document.querySelector('[data-testid="album-card-id1"]')
    fireEvent.click(card)
    expect(onPlay).toHaveBeenCalledWith('id1')
  })

  it('applies now-playing class to the card when playingId matches', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" />)
    const card = document.querySelector('[data-testid="album-card-id1"]')
    expect(card).toHaveClass('now-playing')
  })

  it('renders + button for each card when onToggleSelect is provided', () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumTable
        albums={ALBUMS}
        loading={false}
        onToggleSelect={onToggleSelect}
        selectedIds={new Set()}
      />
    )
    const buttons = screen.getAllByRole('button', { name: /collection/i })
    expect(buttons).toHaveLength(ALBUMS.length)
  })

  it('+ button calls onToggleSelect with album id when tapped on mobile', () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumTable
        albums={ALBUMS}
        loading={false}
        onToggleSelect={onToggleSelect}
        selectedIds={new Set()}
      />
    )
    const buttons = screen.getAllByRole('button', { name: /collection/i })
    fireEvent.click(buttons[0])
    expect(onToggleSelect).toHaveBeenCalledWith('id1')
  })

  it('+ button shows checkmark when album is selected on mobile', () => {
    render(
      <AlbumTable
        albums={ALBUMS}
        loading={false}
        onToggleSelect={() => {}}
        selectedIds={new Set(['id1'])}
      />
    )
    const selected = screen.getByRole('button', { name: /selected/i })
    expect(selected.textContent).toBe('✓')
    const unselected = screen.getAllByRole('button', { name: /add to collection/i })
    expect(unselected[0].textContent).toBe('+')
  })

  it('shows equalizer overlay on album art when playing on mobile', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" />)
    const card = document.querySelector('[data-testid="album-card-id1"]')
    expect(card.querySelector('.now-playing-indicator')).not.toBeNull()
    expect(card.querySelector('.now-playing-indicator .eq-bar')).not.toBeNull()
  })

  it('does not show equalizer on non-playing mobile cards', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} playingId="id1" />)
    const card = document.querySelector('[data-testid="album-card-id2"]')
    expect(card.querySelector('.now-playing-indicator')).toBeNull()
  })

  it('tapping a mobile card opens the album page without playing', () => {
    const onPlay = vi.fn()
    const onOpenAlbum = vi.fn()
    const onFetchTracks = vi.fn().mockResolvedValue([])
    render(<AlbumTable albums={ALBUMS} loading={false} onPlay={onPlay} onOpenAlbum={onOpenAlbum} onFetchTracks={onFetchTracks} />)
    fireEvent.click(screen.getByTestId('album-card-id1'))
    expect(onOpenAlbum).toHaveBeenCalledWith('id1', expect.objectContaining({ name: 'Love Deluxe' }))
    expect(onPlay).not.toHaveBeenCalled()
    // No inline expand on mobile: tracks are not fetched or listed in the card
    expect(onFetchTracks).not.toHaveBeenCalled()
    expect(document.querySelector('.album-card-track-row')).toBeNull()
  })

  it('mobile cards have no ⓘ button', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} onOpenAlbum={vi.fn()} />)
    expect(screen.queryByText('ⓘ')).toBeNull()
  })

  it('has no expand/collapse button on mobile cards', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} onOpenAlbum={vi.fn()} onFetchTracks={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^(expand|collapse)$/i })).toBeNull()
  })

  it('does not show the year on mobile cards', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} />)
    expect(document.querySelector('.album-card-year')).not.toBeInTheDocument()
  })

})

describe('AlbumTable reorderable drag handles (desktop)', () => {
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('does not render drag handles when reorderable is false (default)', () => {
    render(<AlbumTable albums={ALBUMS} />)
    expect(screen.queryByLabelText('Drag to reorder')).not.toBeInTheDocument()
  })

  it('renders a drag handle on each row when reorderable is true', () => {
    render(<AlbumTable albums={ALBUMS} reorderable onReorder={() => {}} />)
    const handles = screen.getAllByLabelText('Drag to reorder')
    expect(handles).toHaveLength(ALBUMS.length)
  })

  it('drag handle displays the braille character ⠿', () => {
    render(<AlbumTable albums={ALBUMS} reorderable onReorder={() => {}} />)
    const handle = screen.getAllByLabelText('Drag to reorder')[0]
    expect(handle.textContent).toContain('⠿')
  })

  it('skips sorting when reorderable is true (preserves array order)', () => {
    // ALBUMS[0] = Love Deluxe (added 2021), ALBUMS[1] = Room On Fire (added 2020)
    // Default sort is added_at desc, which would put Love Deluxe first.
    // But with different sort, order would change. Let's verify array order is preserved
    // by checking albums appear in the same order as the array regardless of sort.
    const albumsReversed = [ALBUMS[1], ALBUMS[0]]
    render(<AlbumTable albums={albumsReversed} reorderable onReorder={() => {}} />)
    const rows = screen.getAllByRole('row').slice(1) // skip header
    expect(rows[0]).toHaveTextContent('Room On Fire')
    expect(rows[1]).toHaveTextContent('Love Deluxe')
  })

  it('does not render sort arrows in column headers when reorderable is true', () => {
    render(<AlbumTable albums={ALBUMS} reorderable onReorder={() => {}} />)
    const headers = screen.getAllByRole('columnheader')
    headers.forEach(h => {
      expect(h.textContent).not.toMatch(/[↑↓]/)
    })
  })
})

describe('AlbumTable reorderable drag handles (mobile)', () => {
  beforeEach(() => useIsMobile.mockReturnValue(true))
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('does not render drag handles on mobile when reorderable is false', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} />)
    expect(screen.queryByLabelText('Drag to reorder')).not.toBeInTheDocument()
  })

  it('renders a drag handle on each card when reorderable is true', () => {
    render(<AlbumTable albums={ALBUMS} loading={false} reorderable onReorder={() => {}} />)
    const handles = screen.getAllByLabelText('Drag to reorder')
    expect(handles).toHaveLength(ALBUMS.length)
  })
})

describe('AlbumTable selection via + button (desktop)', () => {
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('renders + button for each album when onToggleSelect is provided', () => {
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const buttons = screen.getAllByRole('button', { name: /collection/i })
    expect(buttons).toHaveLength(ALBUMS.length)
  })

  it('+ button calls onToggleSelect with album id', async () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set()}
        onToggleSelect={onToggleSelect}
      />
    )
    const buttons = screen.getAllByRole('button', { name: /collection/i })
    await userEvent.click(buttons[0])
    expect(onToggleSelect).toHaveBeenCalledWith('id1')
  })

  it('+ button shows checkmark when album is selected', () => {
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set(['id1'])}
        onToggleSelect={() => {}}
      />
    )
    const selected = screen.getByRole('button', { name: /selected/i })
    expect(selected.textContent).toBe('✓')
    const unselected = screen.getAllByRole('button', { name: /add to collection/i })
    expect(unselected[0].textContent).toBe('+')
  })

  it('does not render + button when onToggleSelect is not provided', () => {
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set()}
      />
    )
    expect(screen.queryByRole('button', { name: /collection/i })).not.toBeInTheDocument()
  })
})

describe('AlbumTable selection via + button (mobile)', () => {
  beforeEach(() => useIsMobile.mockReturnValue(true))
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('album art click does not trigger selection', () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set()}
        onToggleSelect={onToggleSelect}
      />
    )
    const card = document.querySelector('[data-testid="album-card-id1"]')
    const artWrapper = card.querySelector('img').parentElement
    fireEvent.click(artWrapper)
    // onToggleSelect should NOT be called from art click (only from + button)
    expect(onToggleSelect).not.toHaveBeenCalled()
  })

  it('does not render + button when onToggleSelect is not provided', () => {
    render(
      <AlbumTable
        albums={ALBUMS}
        selectedIds={new Set()}
      />
    )
    expect(screen.queryByRole('button', { name: /collection/i })).not.toBeInTheDocument()
  })
})

describe('Equalizer animation GPU compositing', () => {
  let css

  beforeAll(async () => {
    const fs = await import('fs')
    const path = await import('path')
    css = fs.readFileSync(
      path.resolve(__dirname, '../tailwind.css'),
      'utf-8',
    )
  })

  it('eq-bar rule uses static transforms instead of animation', () => {
    const eqBarBlock = css.match(/\.eq-bar\s*\{[^}]+\}/)?.[0]
    expect(eqBarBlock).toBeDefined()
    // Should NOT have infinite animation or will-change (causes scroll jank)
    expect(eqBarBlock).not.toMatch(/animation/)
    expect(eqBarBlock).not.toMatch(/will-change/)
  })

  it('now-playing-indicator rule includes contain property for layout isolation', () => {
    const indicatorBlock = css.match(/\.now-playing-indicator\s*\{[^}]+\}/)?.[0]
    expect(indicatorBlock).toBeDefined()
    expect(indicatorBlock).toMatch(/contain\s*:/)
  })
})

describe('AlbumTable — listens column', () => {
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('renders Listens column header', () => {
    render(<AlbumTable albums={ALBUMS} />)
    expect(screen.getByRole('columnheader', { name: /listens/i })).toBeInTheDocument()
  })

  it('displays listen count for each album', () => {
    const counts = { id1: 5, id2: 12 }
    render(<AlbumTable albums={ALBUMS} listenCounts={counts} />)
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
  })

  it('displays 0 for albums with no listens', () => {
    render(<AlbumTable albums={ALBUMS} listenCounts={{}} />)
    const zeroCells = screen.getAllByText('0')
    expect(zeroCells.length).toBe(2)
  })

  it('sorts by listens descending on first click', async () => {
    const counts = { id1: 3, id2: 10 }
    render(<AlbumTable albums={ALBUMS} listenCounts={counts} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('columnheader', { name: /listens/i }))
    const rows = screen.getAllByRole('row').filter(r => r.classList.contains('album-row'))
    // id2 (10) should come before id1 (3) when sorted desc
    expect(rows[0]).toHaveTextContent('Room On Fire')
    expect(rows[1]).toHaveTextContent('Love Deluxe')
  })
})

describe('AlbumTable — artist click navigation', () => {
  it('calls onArtistClick with artist name when artist text is clicked (desktop)', async () => {
    const onArtistClick = vi.fn()
    render(<AlbumTable albums={ALBUMS} onArtistClick={onArtistClick} />)
    const artistLink = screen.getByTestId('artist-link-Sade')
    await userEvent.click(artistLink)
    expect(onArtistClick).toHaveBeenCalledWith('Sade')
  })

  it('does not trigger onPlay when artist link is clicked', async () => {
    const onArtistClick = vi.fn()
    const onPlay = vi.fn()
    render(<AlbumTable albums={ALBUMS} onArtistClick={onArtistClick} onPlay={onPlay} />)
    const artistLink = screen.getByTestId('artist-link-Sade')
    await userEvent.click(artistLink)
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('calls onArtistClick with artist name when artist text is clicked (mobile)', async () => {
    useIsMobile.mockReturnValue(true)
    const onArtistClick = vi.fn()
    render(<AlbumTable albums={ALBUMS} onArtistClick={onArtistClick} />)
    const artistLink = screen.getByTestId('artist-link-Sade')
    await userEvent.click(artistLink)
    expect(onArtistClick).toHaveBeenCalledWith('Sade')
    useIsMobile.mockReturnValue(false)
  })
})

describe('AlbumTable — focus album request (#218)', () => {
  // added_at descending is the default sort, so alb0 is first and alb59 last.
  const manyAlbums = Array.from({ length: 60 }, (_, i) => ({
    service_id: `alb${i}`,
    name: `Album ${i}`,
    artists: ['Artist'],
    image_url: `https://img/${i}.jpg`,
    release_date: '2024-01-01',
    added_at: new Date(Date.UTC(2024, 0, 60 - i)).toISOString(),
  }))
  let scrollSpy

  beforeEach(() => {
    scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
  })

  afterEach(() => {
    scrollSpy.mockRestore()
    useIsMobile.mockReturnValue(false)
    vi.useRealTimers()
  })

  it('scrolls a far row to center and highlights it', () => {
    render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb55' }} />)
    const row = document.getElementById('row-album-alb55')
    expect(row).toBeInTheDocument()
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
    expect(scrollSpy.mock.contexts.at(-1)).toBe(row)
    expect(row).toHaveClass('focus-highlight')
  })

  it('removes the highlight after about two seconds', () => {
    vi.useFakeTimers()
    render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb3' }} />)
    const row = document.getElementById('row-album-alb3')
    expect(row).toHaveClass('focus-highlight')
    act(() => { vi.advanceTimersByTime(2500) })
    expect(row).not.toHaveClass('focus-highlight')
  })

  it('finds and highlights the mobile card', () => {
    useIsMobile.mockReturnValue(true)
    render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb50' }} />)
    const card = screen.getByTestId('album-card-alb50')
    expect(card).toHaveAttribute('id', 'row-album-alb50')
    expect(card).toHaveClass('focus-highlight')
    expect(scrollSpy.mock.contexts.at(-1)).toBe(card)
  })

  it('handles a new request for the same album again', () => {
    const { rerender } = render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb5' }} />)
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    rerender(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb5' }} />)
    expect(scrollSpy).toHaveBeenCalledTimes(2)
  })

  it('keeps the revealed row when the album list refreshes afterwards', () => {
    // A background sync or a listen-count update hands the table a new
    // array with the same albums; the focused row must not vanish.
    const { rerender } = render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'alb55' }} />)
    expect(document.getElementById('row-album-alb55')).toBeInTheDocument()
    // The app clears the request once it is handled.
    rerender(<AlbumTable albums={manyAlbums} loading={false} focusRequest={null} />)
    rerender(<AlbumTable albums={[...manyAlbums]} loading={false} focusRequest={null} />)
    expect(document.getElementById('row-album-alb55')).toBeInTheDocument()
  })

  it('does nothing when the album is not in the list', () => {
    render(<AlbumTable albums={manyAlbums} loading={false} focusRequest={{ id: 'missing' }} />)
    expect(scrollSpy).not.toHaveBeenCalled()
    expect(document.querySelector('.focus-highlight')).not.toBeInTheDocument()
  })
})

describe('AlbumTable album page', () => {
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('desktop: clicking a row opens the album page without playing', async () => {
    const onOpenAlbum = vi.fn()
    const onPlay = vi.fn()
    render(<AlbumTable albums={ALBUMS} onPlay={onPlay} onOpenAlbum={onOpenAlbum} />)
    await userEvent.click(document.getElementById('row-album-id1'))
    expect(onOpenAlbum).toHaveBeenCalledWith('id1', expect.objectContaining({ name: 'Love Deluxe' }))
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('desktop: Enter on a row opens the album page', async () => {
    const onOpenAlbum = vi.fn()
    render(<AlbumTable albums={ALBUMS} onOpenAlbum={onOpenAlbum} />)
    document.getElementById('row-album-id2').focus()
    await userEvent.keyboard('{Enter}')
    expect(onOpenAlbum).toHaveBeenCalledWith('id2', expect.objectContaining({ name: 'Room On Fire' }))
  })

  it('desktop: the expand chevron and artist link do not open the album page', async () => {
    const onOpenAlbum = vi.fn()
    const onArtistClick = vi.fn()
    render(<AlbumTable albums={ALBUMS} onOpenAlbum={onOpenAlbum} onArtistClick={onArtistClick} onFetchTracks={vi.fn().mockResolvedValue([])} />)
    await userEvent.click(screen.getAllByRole('button', { name: 'Expand' })[0])
    await userEvent.click(screen.getByTestId('artist-link-Sade'))
    expect(onOpenAlbum).not.toHaveBeenCalled()
    expect(onArtistClick).toHaveBeenCalledWith('Sade')
  })

  it('desktop rows have no ⓘ button', () => {
    render(<AlbumTable albums={ALBUMS} onOpenAlbum={vi.fn()} />)
    expect(screen.queryByText('ⓘ')).toBeNull()
  })
})

describe('AlbumTable — remembered sort (#7)', () => {
  it('saves the sort choice to localStorage', async () => {
    render(<AlbumTable albums={ALBUMS} />)

    const header = screen.getByRole('columnheader', { name: /album/i })
    await userEvent.click(header)
    expect(localStorage.getItem('album_sort_key')).toBe('name')
    expect(localStorage.getItem('album_sort_dir')).toBe('asc')

    await userEvent.click(header)
    expect(localStorage.getItem('album_sort_dir')).toBe('desc')
  })

  it('restores the saved sort on mount', () => {
    localStorage.setItem('album_sort_key', 'name')
    localStorage.setItem('album_sort_dir', 'desc')
    render(<AlbumTable albums={ALBUMS} />)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Room On Fire')
    expect(rows[1]).toHaveTextContent('Love Deluxe')
    expect(screen.getByRole('columnheader', { name: /album ↓/i })).toBeInTheDocument()
  })

  it('keeps the sort after unmount and remount', async () => {
    const { unmount } = render(<AlbumTable albums={ALBUMS} />)
    await userEvent.click(screen.getByRole('columnheader', { name: /year/i }))
    unmount()

    render(<AlbumTable albums={ALBUMS} />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Love Deluxe') // 1992 before 2003
    expect(screen.getByRole('columnheader', { name: /year ↑/i })).toBeInTheDocument()
  })

  it('falls back to Date Added, newest first, when the stored values are invalid', () => {
    localStorage.setItem('album_sort_key', 'tier')
    localStorage.setItem('album_sort_dir', 'sideways')
    render(<AlbumTable albums={ALBUMS} />)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Love Deluxe') // added 2021
    expect(rows[1]).toHaveTextContent('Room On Fire') // added 2020
    expect(screen.getByRole('columnheader', { name: /date added ↓/i })).toBeInTheDocument()
  })

  it('can keep its own sort under another key, with its own default', async () => {
    localStorage.setItem('album_sort_key', 'name')
    localStorage.setItem('album_sort_dir', 'desc')
    render(<AlbumTable albums={ALBUMS} sortStorageKey="group_album_sort" defaultSort={{ key: 'release_date', dir: 'desc' }} />)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Room On Fire') // 2003 before 1992
    expect(screen.getByRole('columnheader', { name: /year ↓/i })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('columnheader', { name: /album/i }))
    expect(localStorage.getItem('group_album_sort_key')).toBe('name')
    expect(localStorage.getItem('album_sort_dir')).toBe('desc')
  })

  it('ignores the saved sort in reorderable mode', () => {
    localStorage.setItem('album_sort_key', 'name')
    localStorage.setItem('album_sort_dir', 'desc')
    render(<AlbumTable albums={ALBUMS} reorderable onReorder={() => {}} />)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Love Deluxe')
    expect(rows[1]).toHaveTextContent('Room On Fire')
  })
})

describe('AlbumTable failure and empty states (#236)', () => {
  it('collapses the row again when the track list fails to load', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(null)
    render(<AlbumTable albums={ALBUMS} onFetchTracks={onFetchTracks} />)
    await userEvent.click(screen.getAllByRole('button', { name: /expand/i })[0])
    await waitFor(() => expect(screen.getAllByRole('button', { name: /expand/i })).toHaveLength(ALBUMS.length))
    expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
  })

  it('shows a custom empty message', () => {
    render(<AlbumTable albums={[]} onFetchTracks={() => {}} emptyMessage="Nothing in here yet." />)
    expect(screen.getByText('Nothing in here yet.')).toBeInTheDocument()
  })
})

describe('AlbumTable — virtualized rows (#248)', () => {
  // added_at descending is the default sort, so alb0 is first.
  const many = Array.from({ length: 1000 }, (_, i) => ({
    service_id: `alb${i}`,
    name: `Album ${i}`,
    artists: ['Artist'],
    image_url: `https://img/${i}.jpg`,
    release_date: '2024-01-01',
    added_at: new Date(Date.UTC(2020, 0, 1) + (1000 - i) * 86400000).toISOString(),
  }))
  let unstub

  beforeEach(() => {
    unstub = stubLayout({ viewport: 500, row: 53 })
    resetSavedScrollPositions()
  })

  afterEach(() => {
    unstub()
    useIsMobile.mockReturnValue(false)
  })

  function renderInScroller(props) {
    const ui = p => (
      <div data-scroller="" data-testid="scroller" style={{ overflowY: 'auto' }}>
        <AlbumTable albums={many} loading={false} {...p} />
      </div>
    )
    const utils = render(ui(props))
    return { ...utils, rerenderWith: p => utils.rerender(ui(p)), scroller: screen.getByTestId('scroller') }
  }

  function scrollTo(el, top) {
    act(() => {
      el.scrollTop = top
      fireEvent.scroll(el)
    })
  }

  const albumRows = () => [...document.querySelectorAll('.album-row')]

  it('renders only the desktop rows near the viewport', () => {
    renderInScroller()
    expect(albumRows().length).toBeGreaterThan(5)
    expect(albumRows().length).toBeLessThan(40)
    expect(albumRows()[0]).toHaveTextContent('Album 0')
  })

  it('renders the rows at the scroll position, header still first', () => {
    const { scroller } = renderInScroller()
    scrollTo(scroller, 53 * 600)
    expect(screen.getByText('Album 600')).toBeInTheDocument()
    expect(screen.queryByText('Album 0')).not.toBeInTheDocument()
    expect(screen.getAllByRole('row')[0]).toHaveTextContent('Album')
  })

  it('keeps the table as tall as the whole list', () => {
    renderInScroller()
    const spacers = [...document.querySelectorAll('tbody[aria-hidden="true"] td')]
    const rendered = albumRows().length
    const padding = spacers.reduce((sum, td) => sum + parseInt(td.style.height, 10), 0)
    expect(padding).toBe((1000 - rendered) * 53)
  })

  it('renders only the cards near the viewport on mobile', () => {
    useIsMobile.mockReturnValue(true)
    unstub()
    unstub = stubLayout({ viewport: 500, row: 65 })
    const { scroller } = renderInScroller()
    expect(document.querySelectorAll('.album-card').length).toBeLessThan(40)
    scrollTo(scroller, 65 * 900)
    expect(screen.getByTestId('album-card-alb900')).toBeInTheDocument()
  })

  it('virtualizes reorderable collection lists too', () => {
    const { scroller } = renderInScroller({ reorderable: true, onReorder: () => {} })
    expect(albumRows().length).toBeLessThan(40)
    expect(screen.getAllByLabelText('Drag to reorder').length).toBe(albumRows().length)
    scrollTo(scroller, 53 * 500)
    expect(screen.getByText('Album 500')).toBeInTheDocument()
  })

  it('keeps the scroll position when listen counts or the library refresh', () => {
    const { scroller, rerenderWith } = renderInScroller({ listenCounts: {} })
    scrollTo(scroller, 53 * 600)
    rerenderWith({ albums: [...many], listenCounts: { alb3: 2 } })
    expect(scroller.scrollTop).toBe(53 * 600)
    expect(screen.getByText('Album 600')).toBeInTheDocument()
  })

  it('goes back to the top when the sort changes', async () => {
    const { scroller } = renderInScroller()
    scrollTo(scroller, 53 * 600)
    await userEvent.click(screen.getByText('Album'))
    expect(scroller.scrollTop).toBe(0)
    expect(albumRows()[0]).toHaveTextContent('Album 0')
  })

  it('goes back to the top when the search (filterKey) changes', () => {
    const { scroller, rerenderWith } = renderInScroller({ filterKey: '' })
    scrollTo(scroller, 53 * 600)
    rerenderWith({ filterKey: 'a' })
    expect(scroller.scrollTop).toBe(0)
  })

  it('returns to the same place after remounting with the same scrollKey', () => {
    const { scroller, unmount } = renderInScroller({ scrollKey: 'library-albums' })
    scrollTo(scroller, 53 * 600)
    unmount()
    const again = renderInScroller({ scrollKey: 'library-albums' })
    expect(again.scroller.scrollTop).toBe(53 * 600)
    expect(screen.getByText('Album 600')).toBeInTheDocument()
  })

  it('scrolls to a requested album that is not rendered, then highlights it', async () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    try {
      const onHandled = vi.fn()
      const { scroller } = renderInScroller({ focusRequest: { id: 'alb800' }, onFocusRequestHandled: onHandled })
      await vi.waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(53 * 700))
      const row = await screen.findByText('Album 800')
      await vi.waitFor(() => expect(onHandled).toHaveBeenCalled())
      expect(row.closest('tr')).toHaveClass('focus-highlight')
      expect(scrollSpy.mock.contexts.at(-1)).toBe(row.closest('tr'))
    } finally {
      scrollSpy.mockRestore()
    }
  })

  it('keeps the focused row mounted after scrolling it away', () => {
    const { scroller } = renderInScroller()
    const row = document.getElementById('row-album-alb2')
    act(() => row.focus())
    scrollTo(scroller, 53 * 600)
    expect(document.getElementById('row-album-alb2')).toBe(row)
    expect(document.activeElement).toBe(row)
    expect(screen.queryByText('Album 3')).not.toBeInTheDocument()
  })

  it('arrow keys move focus to a row that was not rendered yet', async () => {
    const { scroller } = renderInScroller()
    const row = document.getElementById('row-album-alb2')
    act(() => row.focus())
    scrollTo(scroller, 53 * 600)
    // alb3 is now outside the window; ArrowDown brings it back and focuses it.
    fireEvent.keyDown(row, { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('row-album-alb3'))
  })
})
