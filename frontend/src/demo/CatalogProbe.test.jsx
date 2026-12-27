import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import CatalogProbe from './CatalogProbe'
import DemoMenu from './DemoMenu'
import { CatalogBusyError } from '../lib/musicbrainz'

vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: () => true }))

const ALBUM = {
  service_id: 'mb:rg1',
  name: 'Blue Train',
  artists: [{ id: 'mb:a', name: 'John Coltrane' }],
  release_date: '1958-01',
  image_url: 'https://coverartarchive.org/release-group/rg1/front-500',
  album_type: 'album',
}

function client(overrides = {}) {
  return {
    searchAlbums: vi.fn(async () => [ALBUM]),
    getAlbum: vi.fn(async () => ({
      album: { ...ALBUM, label: 'Blue Note', total_tracks: 2 },
      tracks: [
        { service_id: 'mb:t1', track_number: 1, disc_number: 1, name: 'Blue Train', duration_ms: 643000, artists: ['John Coltrane'] },
        { service_id: 'mb:t2', track_number: 2, disc_number: 1, name: 'Locomotion', duration_ms: null, artists: ['John Coltrane'] },
      ],
      links: [{ service: 'spotify', url: 'https://open.spotify.com/album/x' }],
    })),
    ...overrides,
  }
}

async function type(text) {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search albums' }), { target: { value: text } })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('CatalogProbe (live MusicBrainz search, demo menu)', () => {
  it('shows matching albums with cover, title and artist', async () => {
    const c = client()
    render(<CatalogProbe client={c} delayMs={0} onClose={() => {}} />)
    await type('blue train')
    const tile = await screen.findByRole('button', { name: /Blue Train/ })
    expect(tile).toHaveTextContent('John Coltrane')
    expect(tile.querySelector('img')).toHaveAttribute('src', ALBUM.image_url.replace('front-500', 'front-250'))
    expect(c.searchAlbums).toHaveBeenCalledWith('blue train')
  })

  it('opens an album with its year, label, tracks and listen links', async () => {
    const c = client()
    render(<CatalogProbe client={c} delayMs={0} onClose={() => {}} />)
    await type('blue train')
    fireEvent.click(await screen.findByRole('button', { name: /Blue Train/ }))
    expect(await screen.findByText('Blue Note')).toBeInTheDocument()
    expect(c.getAlbum).toHaveBeenCalledWith('rg1')
    expect(screen.getByText('1958')).toBeInTheDocument()
    expect(screen.getByText('Locomotion')).toBeInTheDocument()
    expect(screen.getByText('10:43')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Spotify' })).toHaveAttribute('href', 'https://open.spotify.com/album/x')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('searchbox', { name: 'Search albums' })).toHaveValue('blue train')
  })

  it('adds the open album to the library, and takes it out again', async () => {
    const saved = new Set()
    const props = {
      isSaved: key => saved.has(key),
      saveAlbum: vi.fn(async album => { saved.add(album.service_id) }),
      removeSavedAlbum: vi.fn(async key => { saved.delete(key) }),
    }
    const { rerender } = render(<CatalogProbe client={client()} delayMs={0} onClose={() => {}} saved={props} />)
    await type('blue train')
    fireEvent.click(await screen.findByRole('button', { name: /Blue Train/ }))
    await screen.findByText('Blue Note')
    fireEvent.click(screen.getByRole('button', { name: 'Add to library' }))
    // The full album (label, track count) is what gets saved.
    expect(props.saveAlbum).toHaveBeenCalledWith(expect.objectContaining({ service_id: 'mb:rg1', label: 'Blue Note', total_tracks: 2 }))
    rerender(<CatalogProbe client={client()} delayMs={0} onClose={() => {}} saved={{ ...props }} />)
    fireEvent.click(screen.getByRole('button', { name: 'In your library' }))
    expect(props.removeSavedAlbum).toHaveBeenCalledWith('mb:rg1')
  })

  it('says when nothing matches', async () => {
    render(<CatalogProbe client={client({ searchAlbums: vi.fn(async () => []) })} delayMs={0} onClose={() => {}} />)
    await type('zzzz')
    expect(await screen.findByText('No albums found')).toBeInTheDocument()
  })

  it('says when MusicBrainz is busy', async () => {
    const searchAlbums = vi.fn(async () => { throw new CatalogBusyError() })
    render(<CatalogProbe client={client({ searchAlbums })} delayMs={0} onClose={() => {}} />)
    await type('blue')
    expect(await screen.findByText("Can't search right now")).toBeInTheDocument()
  })

  it('swaps a missing cover for a blank tile', async () => {
    render(<CatalogProbe client={client()} delayMs={0} onClose={() => {}} />)
    await type('blue train')
    const img = (await screen.findByRole('button', { name: /Blue Train/ })).querySelector('img')
    fireEvent.error(img)
    expect(img).toHaveAttribute('data-missing', 'true')
  })

  it('goes back to the demo menu', () => {
    const onClose = vi.fn()
    render(<CatalogProbe client={client()} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('DemoMenu album search row', () => {
  const actions = { reset: vi.fn(), onboarding: vi.fn(), realLogin: vi.fn(), simulation: 'none', setSimulation: vi.fn() }

  it('opens the album search page and comes back', () => {
    render(<DemoMenu onClose={() => {}} actions={actions} catalogClient={client()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Album search' }))
    expect(screen.getByTestId('page-bar')).toHaveTextContent('Album search')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByTestId('page-bar')).toHaveTextContent('Demo data')
  })
})
