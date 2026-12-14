import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumPage from './AlbumPage'

const ALBUM = {
  service_id: 'alb1',
  name: 'OK Computer',
  artists: ['Radiohead'],
  image_url: 'https://example.com/cover.jpg',
  release_date: '1997-06-16',
  release_date_precision: 'day',
  label: 'Parlophone',
  album_type: 'album',
  total_tracks: 2,
  copyright: '(C) 1997 Parlophone',
  added_at: '2021-03-04T10:00:00Z',
}

const TRACKS = [
  { service_id: 't1', track_number: 1, name: 'Airbag', duration: '4:44', duration_ms: 284000 },
  { service_id: 't2', track_number: 2, name: 'Paranoid Android', duration: '6:23', duration_ms: 383000 },
]

function renderPage(props = {}) {
  const handlers = {
    onBack: vi.fn(),
    onPlay: vi.fn(),
    onPlayTrack: vi.fn(),
    onArtistClick: vi.fn(),
    onOpenCollection: vi.fn(),
  }
  render(
    <AlbumPage
      album={ALBUM}
      tracks={TRACKS}
      stats={{ play_count: 7, last_played_at: '2026-12-10T08:00:00+00:00' }}
      collections={[{ id: 'c1', name: 'Rainy days' }]}
      folders={[{ id: 'f1', name: 'Moods' }]}
      {...handlers}
      {...props}
    />
  )
  return handlers
}

describe('AlbumPage', () => {
  it('renders header with name and artists', () => {
    renderPage()
    expect(screen.getByTestId('album-page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'OK Computer' })).toBeInTheDocument()
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('accepts artists as {name, id} objects', () => {
    renderPage({ album: { ...ALBUM, artists: [{ name: 'Radiohead', id: 'r1' }] } })
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('renders About rows when values exist', () => {
    renderPage()
    expect(screen.getByText('Jun 16, 1997')).toBeInTheDocument()
    expect(screen.getByText('Parlophone')).toBeInTheDocument()
    expect(screen.getByText('Album')).toBeInTheDocument()
    expect(screen.getByText('(C) 1997 Parlophone')).toBeInTheDocument()
  })

  it('formats release date to the given precision', () => {
    renderPage({ album: { ...ALBUM, release_date: '1997-06', release_date_precision: 'month' } })
    expect(screen.getByText('Jun 1997')).toBeInTheDocument()
  })

  it('hides About rows whose value is missing', () => {
    renderPage({
      album: { ...ALBUM, label: null, album_type: undefined, copyright: null, release_date: null },
    })
    expect(screen.queryByText('Label')).not.toBeInTheDocument()
    expect(screen.queryByText('Type')).not.toBeInTheDocument()
    expect(screen.queryByText('Released')).not.toBeInTheDocument()
    expect(screen.queryByTestId('album-copyright')).not.toBeInTheDocument()
  })

  it('shows track count and summed total length', () => {
    renderPage()
    // 284000 + 383000 ms = 11:07 → 11 min
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks · 11 min')
  })

  it('shows track count alone while tracks are loading', () => {
    renderPage({ tracks: null })
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks')
    expect(screen.getByText('Loading tracks…')).toBeInTheDocument()
  })

  it('shows added date and play stats', () => {
    renderPage()
    expect(screen.getByText('Mar 4, 2021')).toBeInTheDocument()
    expect(screen.getByTestId('album-plays')).toHaveTextContent('7 · last Dec 10, 2026')
  })

  it('shows zero plays without a last-played date', () => {
    renderPage({ stats: { play_count: 0, last_played_at: null } })
    expect(screen.getByTestId('album-plays')).toHaveTextContent(/^0$/)
  })

  it('hides plays while stats are loading', () => {
    renderPage({ stats: null })
    expect(screen.queryByTestId('album-plays')).not.toBeInTheDocument()
  })

  it('renders collection and folder chips; collection chip opens it', async () => {
    const { onOpenCollection } = renderPage()
    expect(screen.getByText('Moods')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rainy days' }))
    expect(onOpenCollection).toHaveBeenCalledWith('c1')
  })

  it('hides the In row when the album is in no collection', () => {
    renderPage({ collections: [], folders: [] })
    expect(screen.queryByText('In')).not.toBeInTheDocument()
  })

  it('tapping a track plays it', async () => {
    const { onPlayTrack } = renderPage()
    await userEvent.click(screen.getByText('Paranoid Android'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:t2')
  })

  it('tapping an artist calls onArtistClick', async () => {
    const { onArtistClick } = renderPage()
    await userEvent.click(screen.getByText('Radiohead'))
    expect(onArtistClick).toHaveBeenCalledWith('Radiohead')
  })

  it('Play starts the whole album', async () => {
    const { onPlay } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(onPlay).toHaveBeenCalledWith('alb1')
  })

  it('Back returns to the previous screen', async () => {
    const { onBack } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('is a page, not a dialog', () => {
    renderPage()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('marks the playing track', () => {
    renderPage({ playingTrackName: 'Paranoid Android' })
    expect(screen.getByText('Paranoid Android').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Airbag').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('puts Back in a top bar like the artist and label pages, outside the scrolling content', () => {
    renderPage()
    const bar = screen.getByTestId('album-page-bar')
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(bar).toHaveTextContent('OK Computer')
    expect(bar).toHaveClass('border-b', 'bg-surface', 'flex-shrink-0')
    expect(screen.getByTestId('album-page-header')).not.toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByTestId('album-page-scroll')).not.toContainElement(bar)
  })

  it('header has the art beside the title and Play', () => {
    renderPage()
    const header = screen.getByTestId('album-page-header')
    expect(header).toContainElement(screen.getByRole('heading', { name: 'OK Computer' }))
    expect(header).toContainElement(screen.getByRole('button', { name: 'Play' }))
    expect(header).toContainElement(screen.getByRole('img'))
    expect(header).toHaveClass('flex-row')
  })

  it('keeps the art a fixed size instead of filling a column', () => {
    renderPage()
    const art = screen.getByRole('img')
    expect(art).toHaveClass('lg:w-52', 'lg:h-52')
    expect(art.className).not.toMatch(/w-full/)
  })

  it('caps the page width so track durations stay near the titles', () => {
    renderPage()
    expect(screen.getByTestId('album-page-content')).toHaveClass('max-w-[1200px]', 'mx-auto')
  })

  it('on wide screens shows tracks with About / Your library beside them', () => {
    renderPage()
    const body = screen.getByTestId('album-page-body')
    expect(body).toHaveClass('md:grid', 'md:grid-cols-[minmax(0,1fr)_260px]', 'lg:grid-cols-[minmax(0,1fr)_300px]')
    const tracks = screen.getByTestId('album-page-tracks')
    const details = screen.getByTestId('album-page-details')
    expect(tracks).toContainElement(screen.getByText('Airbag'))
    expect(details).toContainElement(screen.getByTestId('album-plays'))
    // Tracks come first, so on phones they sit above the details.
    expect(tracks.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
