import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumDetailsSheet from './AlbumDetailsSheet'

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

function renderSheet(props = {}) {
  const handlers = {
    onClose: vi.fn(),
    onPlayTrack: vi.fn(),
    onArtistClick: vi.fn(),
    onOpenCollection: vi.fn(),
  }
  render(
    <AlbumDetailsSheet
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

describe('AlbumDetailsSheet', () => {
  it('renders header with name and artists', () => {
    renderSheet()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'OK Computer' })).toBeInTheDocument()
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('accepts artists as {name, id} objects', () => {
    renderSheet({ album: { ...ALBUM, artists: [{ name: 'Radiohead', id: 'r1' }] } })
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('renders About rows when values exist', () => {
    renderSheet()
    expect(screen.getByText('Jun 16, 1997')).toBeInTheDocument()
    expect(screen.getByText('Parlophone')).toBeInTheDocument()
    expect(screen.getByText('Album')).toBeInTheDocument()
    expect(screen.getByText('(C) 1997 Parlophone')).toBeInTheDocument()
  })

  it('formats release date to the given precision', () => {
    renderSheet({ album: { ...ALBUM, release_date: '1997-06', release_date_precision: 'month' } })
    expect(screen.getByText('Jun 1997')).toBeInTheDocument()
  })

  it('hides About rows whose value is missing', () => {
    renderSheet({
      album: { ...ALBUM, label: null, album_type: undefined, copyright: null, release_date: null },
    })
    expect(screen.queryByText('Label')).not.toBeInTheDocument()
    expect(screen.queryByText('Type')).not.toBeInTheDocument()
    expect(screen.queryByText('Released')).not.toBeInTheDocument()
    expect(screen.queryByTestId('album-copyright')).not.toBeInTheDocument()
  })

  it('shows track count and summed total length', () => {
    renderSheet()
    // 284000 + 383000 ms = 11:07 → 11 min
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks · 11 min')
  })

  it('shows track count alone while tracks are loading', () => {
    renderSheet({ tracks: null })
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks')
    expect(screen.getByText('Loading tracks…')).toBeInTheDocument()
  })

  it('shows added date and play stats', () => {
    renderSheet()
    expect(screen.getByText('Mar 4, 2021')).toBeInTheDocument()
    expect(screen.getByTestId('album-plays')).toHaveTextContent('7 · last Dec 10, 2026')
  })

  it('shows zero plays without a last-played date', () => {
    renderSheet({ stats: { play_count: 0, last_played_at: null } })
    expect(screen.getByTestId('album-plays')).toHaveTextContent(/^0$/)
  })

  it('hides plays while stats are loading', () => {
    renderSheet({ stats: null })
    expect(screen.queryByTestId('album-plays')).not.toBeInTheDocument()
  })

  it('renders collection and folder chips; collection chip opens it', async () => {
    const { onOpenCollection } = renderSheet()
    expect(screen.getByText('Moods')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rainy days' }))
    expect(onOpenCollection).toHaveBeenCalledWith('c1')
  })

  it('hides the In row when the album is in no collection', () => {
    renderSheet({ collections: [], folders: [] })
    expect(screen.queryByText('In')).not.toBeInTheDocument()
  })

  it('tapping a track plays it', async () => {
    const { onPlayTrack } = renderSheet()
    await userEvent.click(screen.getByText('Paranoid Android'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:t2')
  })

  it('tapping an artist calls onArtistClick', async () => {
    const { onArtistClick } = renderSheet()
    await userEvent.click(screen.getByText('Radiohead'))
    expect(onArtistClick).toHaveBeenCalledWith('Radiohead')
  })

  it('closes via the close button', async () => {
    const { onClose } = renderSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes via Escape', async () => {
    const { onClose } = renderSheet()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('closes via backdrop click', async () => {
    const { onClose } = renderSheet()
    await userEvent.click(screen.getByTestId('album-details-backdrop'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes when the grab handle is dragged down', () => {
    const { onClose } = renderSheet()
    const handle = screen.getByTestId('album-details-handle')
    fireEvent.pointerDown(handle, { clientY: 100 })
    fireEvent.pointerMove(handle, { clientY: 250 })
    fireEvent.pointerUp(handle, { clientY: 250 })
    expect(onClose).toHaveBeenCalled()
  })

  it('does not close on a short drag', () => {
    const { onClose } = renderSheet()
    const handle = screen.getByTestId('album-details-handle')
    fireEvent.pointerDown(handle, { clientY: 100 })
    fireEvent.pointerUp(handle, { clientY: 120 })
    expect(onClose).not.toHaveBeenCalled()
  })
})
