import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CatalogProvider } from './CatalogContext'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'
import SpotifyAlbums from './SpotifyAlbums'
import ScopeSwitch from './ScopeSwitch'
import CatalogSearchResults from './CatalogSearchResults'
import SpotifyGroupPage from './SpotifyGroupPage'
import { libraryIndex } from '../../lib/catalog'

const LIB = [{ service_id: 'own1', name: 'Minuit', artists: ['Lila Moreau'] }]

function sp(id, name, type = 'album', artist = 'Lila Moreau') {
  return { service_id: id, name, album_type: type, release_date: '2015-01-01', artists: [{ name: artist, id: 'L1' }], image_url: null }
}

function wrap(ui, overrides = {}) {
  const value = {
    catalog: {
      search: vi.fn(async () => ({ artists: [], albums: [] })),
      artist: vi.fn(async () => ({ artist: { id: 'L1', name: 'Lila Moreau', image_url: null }, albums: [] })),
      label: vi.fn(async () => ({ albums: [] })),
    },
    index: libraryIndex(LIB),
    savingIds: new Set(),
    onSave: vi.fn(),
    onOpenAlbum: vi.fn(),
    onOpenArtist: vi.fn(),
    onOpenLabel: vi.fn(),
    libraryArtists: new Set(['Lila Moreau']),
    ...overrides,
  }
  const { rerender } = render(<CatalogProvider value={value}>{ui}</CatalogProvider>)
  value.rerender = next => rerender(<CatalogProvider value={value}>{next}</CatalogProvider>)
  return value
}

describe('SpotifyAlbumGrid', () => {
  it('marks owned albums and offers + on the rest', async () => {
    const ctx = wrap(<SpotifyAlbumGrid albums={[sp('own1', 'Minuit'), sp('n1', 'Premier Étage')]} />)
    expect(screen.getByLabelText('Minuit is in your library')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add Premier Étage to library' }))
    expect(ctx.onSave).toHaveBeenCalledWith(expect.objectContaining({ service_id: 'n1' }))
    expect(ctx.onOpenAlbum).not.toHaveBeenCalled()
  })

  it('opens an album when its tile is tapped', async () => {
    const ctx = wrap(<SpotifyAlbumGrid albums={[sp('n1', 'Premier Étage')]} />)
    await userEvent.click(screen.getByText('Premier Étage'))
    expect(ctx.onOpenAlbum).toHaveBeenCalledWith('n1', expect.objectContaining({ service_id: 'n1' }))
  })

  it('shows the year and type, and the artist when asked', () => {
    wrap(<SpotifyAlbumGrid albums={[sp('n1', 'Pluie', 'single')]} showArtist />)
    expect(screen.getByText('Lila Moreau · 2015 · Single / EP')).toBeInTheDocument()
  })

  it('shows a saving state', () => {
    wrap(<SpotifyAlbumGrid albums={[sp('n1', 'Pluie')]} />, { savingIds: new Set(['n1']) })
    expect(screen.getByRole('button', { name: 'Adding Pluie to library' })).toBeDisabled()
  })
})

describe('SpotifyAlbums', () => {
  it('loads, reports the count and filters by type', async () => {
    const onLoaded = vi.fn()
    const load = vi.fn(async () => ({ albums: [sp('1', 'Big Album'), sp('2', 'Small EP', 'ep')] }))
    wrap(<SpotifyAlbums load={load} onLoaded={onLoaded} />)
    expect(screen.getByTestId('spotify-albums-loading')).toBeInTheDocument()
    await screen.findByText('Big Album')
    expect(onLoaded).toHaveBeenCalledWith(2)
    await userEvent.click(screen.getByRole('radio', { name: 'EPs' }))
    expect(screen.queryByText('Big Album')).not.toBeInTheDocument()
    expect(screen.getByText('Small EP')).toBeInTheDocument()
  })

  it('says so when the catalogue has nothing', async () => {
    wrap(<SpotifyAlbums load={async () => ({ albums: [] })} emptyText="No albums found." />)
    expect(await screen.findByText('No albums found.')).toBeInTheDocument()
  })

  it('offers Try again after a failure', async () => {
    let fail = true
    const load = vi.fn(async () => { if (fail) throw new Error('x'); return { albums: [sp('1', 'Back')] } })
    wrap(<SpotifyAlbums load={load} />)
    await screen.findByText("Couldn't load albums.")
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Back')).toBeInTheDocument()
  })
})

describe('ScopeSwitch', () => {
  it('shows both counts and switches', async () => {
    const onChange = vi.fn()
    render(<ScopeSwitch value="library" onChange={onChange} libraryCount={3} spotifyCount={8} />)
    expect(screen.getByRole('radio', { name: 'In your library · 3' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: 'All · 8' }))
    expect(onChange).toHaveBeenCalledWith('spotify')
  })

  it('leaves the catalogue count out until it is known', () => {
    render(<ScopeSwitch value="library" onChange={() => {}} libraryCount={3} spotifyCount={null} />)
    expect(screen.getByRole('radio', { name: 'All' })).toBeInTheDocument()
  })
})

describe('CatalogSearchResults', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })

  it('searches after typing pauses and lists artists, albums and labels', async () => {
    const search = vi.fn(async () => ({
      artists: [{ id: 'L1', name: 'Lila Moreau', image_url: null }, { id: 'J1', name: 'Jeanne Moreau', image_url: null }],
      albums: [sp('n1', 'Premier Étage')],
    }))
    const ctx = wrap(<CatalogSearchResults query="moreau" labels={['Maison Moreau']} />, {
      catalog: { search },
    })
    await act(async () => { vi.advanceTimersByTime(400) })
    await screen.findByText('Jeanne Moreau')
    expect(search).toHaveBeenCalledWith('moreau')
    expect(screen.getByText('In your library')).toBeInTheDocument()
    expect(screen.getByText('Premier Étage')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Jeanne Moreau'))
    expect(ctx.onOpenArtist).toHaveBeenCalledWith({ id: 'J1', name: 'Jeanne Moreau' })
    await userEvent.click(screen.getByText('Maison Moreau'))
    expect(ctx.onOpenLabel).toHaveBeenCalledWith('Maison Moreau')
  })

  it('shows matching library albums at once, before the catalogue answers (#397)', async () => {
    const search = vi.fn(() => new Promise(() => {}))
    wrap(<CatalogSearchResults query="minuit" labels={[]} libraryMatches={LIB} />, { catalog: { search } })
    expect(screen.getByRole('heading', { name: 'In your library' })).toBeInTheDocument()
    expect(screen.getByText('Minuit')).toBeInTheDocument()
    expect(screen.getByTestId('catalog-search-loading')).toBeInTheDocument()
  })

  it('keeps the last results on screen, dimmed, while a new search runs (#397)', async () => {
    let answer
    const search = vi.fn(text => (text === 'moreau'
      ? Promise.resolve({ artists: [], albums: [sp('n1', 'Premier Étage')] })
      : new Promise(r => { answer = r })))
    const ctx = wrap(<CatalogSearchResults query="moreau" labels={[]} />, { catalog: { search } })
    await act(async () => { vi.advanceTimersByTime(400) })
    await screen.findByText('Premier Étage')
    ctx.rerender(<CatalogSearchResults query="moreau f" labels={[]} />)
    expect(screen.getByTestId('catalog-search-stale')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Premier Étage')).toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(screen.getByTestId('catalog-search-stale')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByTestId('catalog-search-loading')).toBeNull()
    await act(async () => { answer({ artists: [], albums: [sp('n2', 'Rez')] }) })
    expect(await screen.findByText('Rez')).toBeInTheDocument()
  })

  it('shows no label row when no label matches the search (#397)', async () => {
    const search = vi.fn(async () => ({ artists: [], albums: [] }))
    wrap(<CatalogSearchResults query="X" labels={['Blue Note']} />, { catalog: { search } })
    await act(async () => { vi.advanceTimersByTime(400) })
    await screen.findByText('Nothing matches “X”.')
    expect(screen.queryByRole('heading', { name: 'Labels' })).toBeNull()
    expect(screen.queryByText(/Albums on the label/)).toBeNull()
  })
})

describe('SpotifyGroupPage', () => {
  it('shows an artist who is not in the library with their albums', async () => {
    const artist = vi.fn(async () => ({ artist: { id: 'J1', name: 'Jeanne Moreau', image_url: null }, albums: [sp('j1', 'Jules et Jim', 'album', 'Jeanne Moreau')] }))
    const onBack = vi.fn()
    wrap(<SpotifyGroupPage kind="artist" id="J1" name="Jeanne Moreau" onBack={onBack} backLabel="Library" />, {
      catalog: { artist },
    })
    expect(screen.getByRole('heading', { name: 'Jeanne Moreau' })).toBeInTheDocument()
    expect(screen.getByText('Artist info')).toBeInTheDocument()
    await screen.findByText('Jules et Jim')
    expect(artist).toHaveBeenCalledWith({ id: 'J1', name: 'Jeanne Moreau' })
    expect(screen.getByText('Not in your library · 1 album')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('shows a label from the catalogue', async () => {
    const label = vi.fn(async () => ({ albums: [sp('x', 'Nocturnes', 'album', 'Élodie')] }))
    wrap(<SpotifyGroupPage kind="label" name="Maison Bleue" onBack={() => {}} />, { catalog: { label } })
    expect(screen.getByText('Label info')).toBeInTheDocument()
    await screen.findByText('Nocturnes')
    expect(label).toHaveBeenCalledWith('Maison Bleue')
  })
})
