import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ArtistsView from './ArtistsView'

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

describe('ArtistsView — sort, singletons and grid', () => {
  it('defaults to A–Z and offers the same sorts as Labels', () => {
    render(<ArtistsView {...defaultProps} />)
    const select = screen.getByRole('combobox', { name: /sort artists/i })
    expect(select).toHaveValue('az')
    expect(within(select).getAllByRole('option').map(o => o.textContent))
      .toEqual(['Most albums', 'Most played', 'Recently added', 'A–Z', 'Oldest era'])
  })

  it('sorts by most albums and persists the sort', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /sort artists/i }), 'albums')
    expect(rowNames()).toEqual(['Radiohead', 'John Coltrane', 'Portishead'])
    expect(localStorage.getItem('bummer.artistsSort')).toBe('albums')
  })

  it('sorts by most played', async () => {
    render(<ArtistsView {...defaultProps} listenCounts={{ a4: 7 }} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /sort artists/i }), 'plays')
    expect(rowNames()[0]).toBe('Portishead')
  })

  it('sorts by oldest era', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /sort artists/i }), 'era')
    expect(rowNames()).toEqual(['John Coltrane', 'Portishead', 'Radiohead'])
  })

  it('restores a stored sort', () => {
    localStorage.setItem('bummer.artistsSort', 'recent')
    render(<ArtistsView {...defaultProps} />)
    expect(rowNames()).toEqual(['Portishead', 'John Coltrane', 'Radiohead'])
  })

  it('shows an era span in the stat line', () => {
    render(<ArtistsView {...defaultProps} />)
    expect(screen.getByTestId('artist-row-Radiohead')).toHaveTextContent('2 albums · 1997–2000')
  })

  it('groups single-album artists when asked, and persists it', async () => {
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByRole('checkbox', { name: /group single-album artists/i }))
    expect(rowNames()).toEqual(['Radiohead', 'Single-album artists'])
    expect(localStorage.getItem('bummer.artistsSingletons')).toBe('true')
  })

  it('opens the single-album bucket with its albums by artist', async () => {
    localStorage.setItem('bummer.artistsSingletons', 'true')
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('artist-row-Single-album artists'))
    expect(screen.getByRole('heading', { name: 'Single-album artists' })).toBeInTheDocument()
    expect(screen.getByText('Blue Train')).toBeInTheDocument()
    expect(screen.getByText('Dummy')).toBeInTheDocument()
  })

  it('switches to a grid of artist tiles and persists it', async () => {
    render(<ArtistsView {...defaultProps} artistImages={{ Radiohead: '/rh.jpg' }} />)
    await userEvent.click(screen.getByRole('button', { name: /grid view/i }))
    const tile = screen.getByTestId('artist-tile-Radiohead')
    expect(tile).toHaveTextContent('Radiohead')
    expect(tile).toHaveTextContent('2 albums')
    expect(within(tile).getByAltText('Radiohead').src).toContain('/rh.jpg')
    // No profile image: falls back to a mosaic of album covers.
    expect(within(screen.getByTestId('artist-tile-Portishead')).getByTestId('cover-mosaic')).toBeInTheDocument()
    expect(localStorage.getItem('bummer.artistsViewMode')).toBe('grid')
  })

  it('opens the artist page from a grid tile', async () => {
    localStorage.setItem('bummer.artistsViewMode', 'grid')
    render(<ArtistsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('artist-tile-Radiohead'))
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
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

describe('ArtistsView — lazy rendering', () => {
  let intersectionCallback = null
  const mockObserverInstance = {
    observe: vi.fn(),
    disconnect: vi.fn(),
    unobserve: vi.fn(),
  }

  beforeEach(() => {
    intersectionCallback = null
    global.IntersectionObserver = vi.fn(function (callback) {
      intersectionCallback = callback
      return mockObserverInstance
    })
  })

  it('renders only first 30 artist rows when list exceeds batch size', () => {
    const manyAlbums = Array.from({ length: 35 }, (_, i) => ({
      service_id: `a${i}`,
      name: `Album ${i}`,
      artists: [{ name: `Artist ${i}`, id: `ar${i}` }],
      image_url: `/img${i}.jpg`,
      release_date: '2024',
      added_at: '2024-01-01',
      total_tracks: 10,
    }))
    render(<ArtistsView {...defaultProps} albums={manyAlbums} />)
    const rows = screen.getAllByTestId(/^artist-row-/)
    expect(rows).toHaveLength(30)
    expect(document.querySelector('[data-testid="load-more-sentinel"]')).toBeInTheDocument()
  })

  it('renders all artist rows when list is 30 or fewer', () => {
    render(<ArtistsView {...defaultProps} />)
    expect(document.querySelector('[data-testid="load-more-sentinel"]')).not.toBeInTheDocument()
  })
})

describe('ArtistsView — rename and merge (#228)', () => {
  async function openOptions(rowName) {
    await userEvent.click(screen.getByTestId(`artist-row-${rowName}`))
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
  }

  it('renames an artist and follows it to the new name', async () => {
    const onSetArtistAlias = vi.fn()
    const { rerender } = render(<ArtistsView {...defaultProps} onSetArtistAlias={onSetArtistAlias} />)
    await openOptions('Radiohead')
    await userEvent.click(screen.getByRole('menuitem', { name: /^rename/i }))
    const input = screen.getByRole('textbox', { name: /new artist name/i })
    await userEvent.clear(input)
    await userEvent.type(input, 'On a Friday{Enter}')
    expect(onSetArtistAlias).toHaveBeenCalledWith('radiohead', 'On a Friday')
    rerender(<ArtistsView {...defaultProps} onSetArtistAlias={onSetArtistAlias} artistAliases={{ radiohead: 'On a Friday' }} />)
    expect(screen.getByRole('heading', { name: 'On a Friday' })).toBeInTheDocument()
    expect(screen.getByText('Kid A')).toBeInTheDocument()
  })

  it('merges an artist into another and follows it', async () => {
    const onSetArtistAlias = vi.fn()
    const { rerender } = render(<ArtistsView {...defaultProps} onSetArtistAlias={onSetArtistAlias} />)
    await openOptions('Portishead')
    await userEvent.click(screen.getByRole('menuitem', { name: /merge into/i }))
    await userEvent.click(within(screen.getByTestId('merge-picker')).getByRole('button', { name: 'Radiohead' }))
    expect(onSetArtistAlias).toHaveBeenCalledWith('portishead', 'Radiohead')
    rerender(<ArtistsView {...defaultProps} artistAliases={{ portishead: 'Radiohead' }} />)
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(screen.getByText('Dummy')).toBeInTheDocument()
  })

  it('undoes a merge via onDeleteArtistAlias', async () => {
    const onDeleteArtistAlias = vi.fn()
    render(<ArtistsView {...defaultProps} artistAliases={{ portishead: 'Radiohead' }} onDeleteArtistAlias={onDeleteArtistAlias} />)
    expect(screen.queryByTestId('artist-row-Portishead')).not.toBeInTheDocument()
    await openOptions('Radiohead')
    await userEvent.click(screen.getByRole('menuitem', { name: /undo merge of portishead/i }))
    expect(onDeleteArtistAlias).toHaveBeenCalledWith('portishead')
  })

  it('opens the merged artist for a targetArtist that was merged away', () => {
    render(<ArtistsView {...defaultProps} artistAliases={{ portishead: 'Radiohead' }} targetArtist="Portishead" />)
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
  })

  it('keeps the Spotify photo after a rename', () => {
    render(<ArtistsView {...defaultProps} artistAliases={{ radiohead: 'On a Friday' }} artistImages={{ Radiohead: 'https://img/rh.jpg' }} />)
    const row = screen.getByTestId('artist-row-On a Friday')
    expect(within(row).getByAltText('On a Friday').src).toContain('https://img/rh.jpg')
  })

  it('groups case and spacing variants of one artist', () => {
    const albums = [...ALBUMS, { service_id: 'a9', name: 'Amnesiac', artists: [{ name: 'radiohead ' }], release_date: '2001' }]
    render(<ArtistsView {...defaultProps} albums={albums} />)
    expect(rowNames()).toEqual(['John Coltrane', 'Portishead', 'Radiohead'])
  })
})

describe('ArtistsView — undo rename', () => {
  it('stays on the artist under its old name', async () => {
    const onDeleteArtistAlias = vi.fn()
    const { rerender } = render(<ArtistsView {...defaultProps} artistAliases={{ radiohead: 'On a Friday' }} onDeleteArtistAlias={onDeleteArtistAlias} />)
    await userEvent.click(screen.getByTestId('artist-row-On a Friday'))
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /undo rename/i }))
    expect(onDeleteArtistAlias).toHaveBeenCalledWith('radiohead')
    rerender(<ArtistsView {...defaultProps} artistAliases={{}} onDeleteArtistAlias={onDeleteArtistAlias} />)
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
  })
})
