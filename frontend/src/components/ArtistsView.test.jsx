import React from 'react'
import { render, screen, within, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ArtistsView from './ArtistsView'
import { stubLayout } from '../test/layout'
import { resetSavedScrollPositions } from '../hooks/useVirtualRows'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: [{ name: 'Radiohead', id: 'rh1' }], image_url: '/rc1.jpg', release_date: '1997', added_at: '2024-01-01', total_tracks: 12 },
  { service_id: 'a2', name: 'Kid A', artists: [{ name: 'Radiohead', id: 'rh1' }], image_url: '/rc2.jpg', release_date: '2000', added_at: '2024-02-01', total_tracks: 10 },
  { service_id: 'a3', name: 'Blue Train', artists: [{ name: 'John Coltrane', id: 'jc1' }], image_url: '/jc1.jpg', release_date: '1958', added_at: '2024-03-01', total_tracks: 5 },
  { service_id: 'a4', name: 'Dummy', artists: [{ name: 'Portishead', id: 'ph1' }], image_url: '/ph1.jpg', release_date: '1994', added_at: '2024-04-01', total_tracks: 11 },
]

const defaultProps = {
  albums: ALBUMS,
  search: '',
  onFetchTracks: vi.fn().mockResolvedValue([]),
  onPlay: vi.fn(),
  onPlayTrack: vi.fn(),
  playingId: null,
  playingTrackName: null,
  collections: [],
  albumCollectionMap: {},
  onToggleCollection: vi.fn(),
  onCreateCollection: vi.fn(),
}

beforeEach(() => {
  localStorage.clear()
})

const rowNames = () =>
  screen.getAllByTestId(/^artist-row-/).map(el => within(el).getByTestId('artist-name').textContent)

const sortButton = name => within(screen.getByRole('group', { name: /sort artists/i })).getByRole('button', { name })

describe('ArtistsView — sort', () => {
  it('defaults to A–Z and offers every Labels sort except Era, as tab-style buttons', () => {
    render(<ArtistsView {...defaultProps} />)
    const group = screen.getByRole('group', { name: /sort artists/i })
    expect(within(group).getAllByRole('button').map(b => b.textContent))
      .toEqual(['Albums', 'Plays', 'Recent', 'A–Z'])
    expect(sortButton('A–Z')).toHaveAttribute('aria-pressed', 'true')
    expect(sortButton('Albums')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('sorts by most albums and persists the sort', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(sortButton('Albums'))
    expect(rowNames()).toEqual(['Radiohead', 'John Coltrane', 'Portishead'])
    expect(sortButton('Albums')).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('bummer.artistsSort')).toBe('albums')
  })

  it('sorts by most played', async () => {
    render(<ArtistsView {...defaultProps} listenCounts={{ a4: 7 }} />)
    await userEvent.click(sortButton('Plays'))
    expect(rowNames()[0]).toBe('Portishead')
  })

  it('falls back to A–Z when the stored sort is Era (#250)', () => {
    localStorage.setItem('bummer.artistsSort', 'era')
    render(<ArtistsView {...defaultProps} />)
    expect(sortButton('A–Z')).toHaveAttribute('aria-pressed', 'true')
    expect(rowNames()).toEqual(['John Coltrane', 'Portishead', 'Radiohead'])
  })

  it('restores a stored sort', () => {
    localStorage.setItem('bummer.artistsSort', 'recent')
    render(<ArtistsView {...defaultProps} />)
    expect(rowNames()).toEqual(['Portishead', 'John Coltrane', 'Radiohead'])
  })

  it('shows only the album count in the stat line, no date range', () => {
    render(<ArtistsView {...defaultProps} />)
    const row = screen.getByTestId('artist-row-Radiohead')
    expect(row).toHaveTextContent('2 albums')
    expect(row).not.toHaveTextContent('1997')
  })

  it('has no option to group single-album artists', () => {
    render(<ArtistsView {...defaultProps} />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/single-album/i)).not.toBeInTheDocument()
  })

  it('is list-only: no grid toggle', () => {
    render(<ArtistsView {...defaultProps} />)
    expect(screen.queryByRole('button', { name: /grid view/i })).not.toBeInTheDocument()
  })
})

describe('ArtistsView — artist list', () => {
  it('groups albums by artist and shows sorted artist names', () => {
    render(<ArtistsView {...defaultProps} />)
    const artists = screen.getAllByTestId(/^artist-row-/)
    const names = artists.map(el => within(el).getByTestId('artist-name').textContent)
    expect(names).toEqual(['John Coltrane', 'Portishead', 'Radiohead'])
  })

  it('shows album count per artist', () => {
    render(<ArtistsView {...defaultProps} />)
    const radioheadRow = screen.getByTestId('artist-row-Radiohead')
    expect(radioheadRow).toHaveTextContent('2 albums')
  })

  it('shows AlbumArtStrip images for each artist row', () => {
    render(<ArtistsView {...defaultProps} />)
    const radioheadRow = screen.getByTestId('artist-row-Radiohead')
    const images = radioheadRow.querySelectorAll('img')
    expect(images.length).toBe(2) // Radiohead has 2 albums
    expect(images[0].src).toContain('/rc1.jpg')
    expect(images[1].src).toContain('/rc2.jpg')
  })

  it('renders AlbumArtStrip images at 62px size', () => {
    render(<ArtistsView {...defaultProps} />)
    const radioheadRow = screen.getByTestId('artist-row-Radiohead')
    const images = radioheadRow.querySelectorAll('img')
    expect(images[0].getAttribute('width')).toBe('62')
    expect(images[0].getAttribute('height')).toBe('62')
  })

  it('filters artists by artist name matching search', () => {
    render(<ArtistsView {...defaultProps} search="coltrane" />)
    const artists = screen.getAllByTestId(/^artist-row-/)
    expect(artists.length).toBe(1)
    expect(artists[0]).toHaveTextContent('John Coltrane')
  })

  it('filters artists by album name matching search (shows all artist albums)', () => {
    render(<ArtistsView {...defaultProps} search="kid a" />)
    const artists = screen.getAllByTestId(/^artist-row-/)
    expect(artists.length).toBe(1)
    expect(artists[0]).toHaveTextContent('Radiohead')
  })

  it('shows empty state when no artists match search', () => {
    render(<ArtistsView {...defaultProps} search="zzzzz" />)
    expect(screen.queryAllByTestId(/^artist-row-/)).toHaveLength(0)
    expect(screen.getByText(/no artists/i)).toBeInTheDocument()
  })
})

describe('ArtistsView — artist detail', () => {
  it('navigates to artist detail when an artist row is clicked', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('artist-row-Radiohead'))
    expect(screen.getByText('← Back')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(screen.getByText('2 albums')).toBeInTheDocument()
  })

  it('shows all albums by the selected artist in an AlbumTable', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('artist-row-Radiohead'))
    expect(screen.getByText('OK Computer')).toBeInTheDocument()
    expect(screen.getByText('Kid A')).toBeInTheDocument()
    expect(screen.queryByText('Blue Train')).not.toBeInTheDocument()
  })

  it('returns to artist list when Back is clicked', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('artist-row-Radiohead'))
    await userEvent.click(screen.getByText('← Back'))
    expect(screen.getByTestId('artist-row-Radiohead')).toBeInTheDocument()
  })
})

describe('ArtistsView — targetArtist navigation', () => {
  it('auto-selects artist detail when targetArtist is provided', () => {
    render(<ArtistsView {...defaultProps} targetArtist="Radiohead" />)
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(screen.getByText('← Back')).toBeInTheDocument()
  })

  it('calls onClearTargetArtist after navigating to the target artist', () => {
    const onClearTargetArtist = vi.fn()
    render(<ArtistsView {...defaultProps} targetArtist="Radiohead" onClearTargetArtist={onClearTargetArtist} />)
    expect(onClearTargetArtist).toHaveBeenCalled()
  })

  it('shows the artist list normally when targetArtist is null', () => {
    render(<ArtistsView {...defaultProps} targetArtist={null} />)
    expect(screen.getByTestId('artist-row-Radiohead')).toBeInTheDocument()
    expect(screen.getByTestId('artist-row-John Coltrane')).toBeInTheDocument()
  })
})

describe('ArtistsView — artist profile images', () => {
  it('renders artist profile image when artistImages prop provides URL', () => {
    const artistImages = { 'John Coltrane': 'https://img/jc.jpg' }
    render(<ArtistsView {...defaultProps} artistImages={artistImages} />)
    const row = screen.getByTestId('artist-row-John Coltrane')
    const img = within(row).getByAltText('John Coltrane')
    expect(img).toBeInTheDocument()
    expect(img.src).toContain('https://img/jc.jpg')
    expect(img.className).toContain('rounded-full')
  })

  it('renders letter fallback when artistImages has no URL for artist', () => {
    render(<ArtistsView {...defaultProps} artistImages={{}} />)
    const row = screen.getByTestId('artist-row-John Coltrane')
    expect(within(row).queryByAltText('John Coltrane')).not.toBeInTheDocument()
  })
})

describe('ArtistsView — virtualized list (#248)', () => {
  const manyAlbums = Array.from({ length: 500 }, (_, i) => ({
    service_id: `a${i}`,
    name: `Album ${i}`,
    artists: [{ name: `Artist ${String(i).padStart(3, '0')}`, id: `ar${i}` }],
    image_url: `/img${i}.jpg`,
    release_date: '2024',
    added_at: '2024-01-01',
    total_tracks: 10,
  }))
  let unstub
  beforeEach(() => {
    unstub = stubLayout({ viewport: 630, row: 63 })
    resetSavedScrollPositions()
  })
  afterEach(() => unstub())

  function renderInScroller(props = {}) {
    render(
      <div data-scroller="" data-testid="scroller" style={{ overflowY: 'auto' }}>
        <ArtistsView {...defaultProps} albums={manyAlbums} {...props} />
      </div>,
    )
    return screen.getByTestId('scroller')
  }

  function scrollTo(el, top) {
    act(() => {
      el.scrollTop = top
      fireEvent.scroll(el)
    })
  }

  it('renders only the artist rows near the viewport', () => {
    renderInScroller()
    const rows = screen.getAllByTestId(/^artist-row-/)
    expect(rows.length).toBeLessThan(40)
    expect(rows[0]).toHaveAttribute('data-testid', 'artist-row-Artist 000')
    expect(screen.queryByTestId('artist-row-Artist 499')).not.toBeInTheDocument()
  })

  it('renders the artists at the scroll position', () => {
    const scroller = renderInScroller()
    scrollTo(scroller, 63 * 300)
    expect(screen.getByTestId('artist-row-Artist 300')).toBeInTheDocument()
    expect(screen.queryByTestId('artist-row-Artist 000')).not.toBeInTheDocument()
  })

  it('returns to the same place after opening an artist and going back', async () => {
    const scroller = renderInScroller()
    scrollTo(scroller, 63 * 300)
    await userEvent.click(screen.getByTestId('artist-row-Artist 302'))
    await userEvent.click(screen.getByText('← Back'))
    expect(scroller.scrollTop).toBe(63 * 300)
    expect(screen.getByTestId('artist-row-Artist 302')).toBeInTheDocument()
  })
})

describe('ArtistsView — album page', () => {
  it('forwards onOpenAlbum to the artist album list', async () => {
    const onOpenAlbum = vi.fn()
    render(<ArtistsView {...defaultProps} onOpenAlbum={onOpenAlbum} />)
    await userEvent.click(screen.getByTestId('artist-row-John Coltrane'))
    await userEvent.click(screen.getByText('Blue Train'))
    expect(onOpenAlbum).toHaveBeenCalledWith('a3', expect.objectContaining({ name: 'Blue Train' }))
  })
})
