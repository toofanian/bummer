import { render, screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ArtistPage from './ArtistPage'
import { groupByArtist } from '../lib/artists'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: '/1.jpg', release_date: '1997', added_at: '2024-01-01' },
  { service_id: 'a2', name: 'Kid A', artists: ['Radiohead'], label: 'Parlophone Records', image_url: '/2.jpg', release_date: '2000', added_at: '2024-02-01' },
  { service_id: 'a3', name: 'In Rainbows', artists: ['Radiohead'], label: 'XL Recordings', image_url: '/3.jpg', release_date: '2007-10-10', added_at: '2024-03-01' },
  { service_id: 'b1', name: 'Blue Train', artists: ['John Coltrane'], label: 'Blue Note', image_url: '/4.jpg', release_date: '1958', added_at: '2024-03-01' },
  { service_id: 'p1', name: 'Dummy', artists: ['Portishead'], label: 'Go! Beat', image_url: '/5.jpg', release_date: '1994', added_at: '2024-03-01' },
]

function setup(props = {}) {
  const groups = groupByArtist(ALBUMS)
  const group = props.group ?? groups.find(g => g.name === 'Radiohead')
  const handlers = {
    onBack: vi.fn(),
    onPlay: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
  }
  render(
    <ArtistPage
      group={group}
      listenCounts={{ a1: 4, a3: 1 }}
      albumCollectionMap={{}}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

beforeEach(() => {
  localStorage.clear()
})

function order(names) {
  const text = document.body.textContent
  return [...names].sort((a, b) => text.indexOf(a) - text.indexOf(b))
}

describe('ArtistPage — header', () => {
  it('shows back, name, profile image and only the album count', () => {
    setup({ imageUrl: '/rh.jpg' })
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(screen.getByAltText('Radiohead').src).toContain('/rh.jpg')
    expect(screen.getByTestId('artist-meta')).toHaveTextContent(/^3 albums$/)
  })

  it('has no stats, actions or view switch', () => {
    setup()
    expect(screen.queryByText(/\d+ labels?|Top label/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+ plays?/)).not.toBeInTheDocument()
    expect(screen.queryByText('1997–2007')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /random album/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /make a collection/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /artist page view/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Timeline' })).not.toBeInTheDocument()
  })

  it('goes back', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(h.onBack).toHaveBeenCalled()
  })
})

describe('ArtistPage — albums', () => {
  it('lists the albums in one list, newest release first', () => {
    setup()
    expect(order(['OK Computer', 'Kid A', 'In Rainbows'])).toEqual(['In Rainbows', 'Kid A', 'OK Computer'])
  })

  it('keeps newest first even when the library is sorted another way', () => {
    localStorage.setItem('album_sort_key', 'name')
    localStorage.setItem('album_sort_dir', 'asc')
    setup()
    expect(order(['OK Computer', 'Kid A', 'In Rainbows'])).toEqual(['In Rainbows', 'Kid A', 'OK Computer'])
  })
})

describe('ArtistPage — label links (#279)', () => {
  it('lists each label once and opens a label page when one is tapped', async () => {
    const onLabelClick = vi.fn()
    setup({ onLabelClick })
    const row = screen.getByTestId('group-related')
    expect(row).toHaveTextContent(/^Parlophone, XL Recordings$/)
    await userEvent.click(screen.getByRole('button', { name: 'XL Recordings' }))
    expect(onLabelClick).toHaveBeenCalledWith('XL Recordings')
  })
})

describe('ArtistPage — All albums (#365, #397)', () => {
  it('switches to all the artist’s albums in the catalogue, found by name', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const artist = vi.fn(async () => ({
      artist: { id: 'RH', name: 'Radiohead' },
      albums: [
        { service_id: 'a1', name: 'OK Computer', album_type: 'album', artists: [{ name: 'Radiohead' }] },
        { service_id: 's1', name: 'Amnesiac', album_type: 'album', artists: [{ name: 'Radiohead' }] },
      ],
    }))
    const groups = groupByArtist(ALBUMS)
    render(
      <CatalogProvider value={{ catalog: { artist }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
        <ArtistPage group={groups.find(g => g.name === 'Radiohead')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
      </CatalogProvider>,
    )
    expect(screen.getByRole('tab', { name: 'In your library · 3' })).toHaveAttribute('aria-selected', 'true')
    // The counts are on the tabs (#549), so the separate album count goes.
    expect(screen.queryByTestId('artist-meta')).not.toBeInTheDocument()
    // All starts loading as the page opens, so it's ready when picked.
    expect(artist).toHaveBeenCalledWith({ id: null, name: 'Radiohead' })
    await userEvent.click(await screen.findByRole('tab', { name: 'All · 2' }))
    expect(await screen.findByText('Amnesiac')).toBeInTheDocument()
    expect(artist).toHaveBeenCalledWith({ id: null, name: 'Radiohead' })
    expect(screen.getByLabelText('OK Computer is in your library')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All · 2' })).toBeInTheDocument()
  })

  it('has no switch without the catalog (Apple Music, tests)', () => {
    setup()
    expect(screen.getByTestId('artist-meta')).toHaveTextContent(/^3 albums$/)
    expect(screen.queryByRole('tablist', { name: 'Show albums' })).not.toBeInTheDocument()
  })
})

describe('ArtistPage — album menu (#348)', () => {
  it('right click on an album row opens the album menu', () => {
    const onAlbumMenu = vi.fn()
    setup({ onAlbumMenu })
    const row = document.getElementById('row-album-a2')
    fireEvent.contextMenu(row)
    expect(onAlbumMenu).toHaveBeenCalledWith(expect.objectContaining({ service_id: 'a2' }), row)
    expect(row.querySelector('[data-tile-cover]')).not.toBeNull()
  })
})

describe('ArtistPage — pinned compact header (#565)', () => {
  // jsdom has no layout: place the name heading by hand, then scroll.
  async function scrollTo(top, headingTop) {
    const { act } = await import('react')
    const pane = screen.getByTestId('group-page-scroll')
    const heading = screen.getByRole('heading', { name: 'Radiohead' })
    pane.getBoundingClientRect = () => ({ top: 44, bottom: 852, left: 0, right: 393, width: 393, height: 808 })
    heading.getBoundingClientRect = () => ({ top: headingTop, bottom: headingTop + 24, left: 0, right: 393, width: 393, height: 24 })
    act(() => {
      pane.scrollTop = top
      pane.dispatchEvent(new Event('scroll'))
    })
  }

  it('is hidden while the name is on screen', async () => {
    setup({ imageUrl: '/rh.jpg' })
    await scrollTo(100, 200)
    const compact = screen.getByTestId('group-compact-header')
    expect(compact).toHaveAttribute('aria-hidden', 'true')
    expect(compact).toHaveAttribute('inert')
  })

  it('pins a small photo, the name and the album count once the name scrolls away', async () => {
    setup({ imageUrl: '/rh.jpg' })
    await scrollTo(300, 40)
    const compact = screen.getByTestId('group-compact-header')
    expect(compact).not.toHaveAttribute('aria-hidden')
    expect(within(compact).getByText('Radiohead')).toBeInTheDocument()
    expect(within(compact).getByText('3 albums')).toBeInTheDocument()
    expect(compact.querySelector('img').src).toContain('/rh.jpg')
  })

  it('hides again when scrolled back up', async () => {
    setup()
    await scrollTo(300, 40)
    await scrollTo(20, 280)
    expect(screen.getByTestId('group-compact-header')).toHaveAttribute('aria-hidden', 'true')
  })

  it('sits outside the scroll pane and is phone only, like the album page', () => {
    setup()
    const compact = screen.getByTestId('group-compact-header')
    expect(screen.getByTestId('group-page-scroll').contains(compact)).toBe(false)
    expect(compact.className).toMatch(/\bmd:hidden\b/)
    expect(compact).toHaveClass('h-14')
  })
})
