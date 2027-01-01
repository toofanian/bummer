import { render, screen, act, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CatalogProvider } from './CatalogContext'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'
import SpotifyAlbums from './SpotifyAlbums'
import SearchMore from './SearchMore'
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
    expect(onLoaded).toHaveBeenCalledWith(2, true)
    await userEvent.click(screen.getByRole('radio', { name: 'EPs' }))
    expect(screen.queryByText('Big Album')).not.toBeInTheDocument()
    expect(screen.getByText('Small EP')).toBeInTheDocument()
  })

  it('says so when the catalogue has nothing', async () => {
    wrap(<SpotifyAlbums load={async () => ({ albums: [] })} emptyText="No albums found." />)
    const empty = await screen.findByTestId('catalog-empty')
    expect(empty).toHaveTextContent('No albums found.')
    expect(empty.querySelector('svg')).not.toBeNull()
  })

  describe('further pages (#562)', () => {
    let observers
    beforeEach(() => {
      observers = []
      vi.stubGlobal('IntersectionObserver', class {
        constructor(cb) { this.cb = cb; observers.push(this) }
        observe(el) { this.el = el }
        unobserve() {}
        disconnect() { this.gone = true }
      })
    })
    afterEach(() => { vi.unstubAllGlobals() })
    // The observer is set up in an effect after the list shows, which can
    // run a moment after the text is on screen: wait for it first.
    const reachEnd = async () => {
      await waitFor(() => expect(observers.some(o => !o.gone && o.el)).toBe(true))
      act(() => {
        for (const o of observers.filter(o => !o.gone && o.el)) o.cb([{ isIntersecting: true, target: o.el }])
      })
    }

    it('loads the next page when the end of the list comes into view, and says when it has all', async () => {
      const onLoaded = vi.fn()
      const page2 = { albums: [sp('1', 'One'), sp('2', 'Two')], more: null }
      const more = vi.fn(async () => page2)
      wrap(<SpotifyAlbums load={async () => ({ albums: [sp('1', 'One')], more })} onLoaded={onLoaded} />)
      await screen.findByText('One')
      // Not complete yet: tiles stand in for what's still to come.
      expect(screen.getByTestId('spotify-albums-more')).toBeInTheDocument()
      expect(onLoaded).toHaveBeenLastCalledWith(1, false)
      expect(more).not.toHaveBeenCalled()
      await reachEnd()
      expect(await screen.findByText('Two')).toBeInTheDocument()
      expect(more).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('spotify-albums-more')).not.toBeInTheDocument()
      expect(onLoaded).toHaveBeenLastCalledWith(2, true)
    })

    it('keeps the list and offers Try again when a further page fails', async () => {
      let fail = true
      const more = vi.fn(async () => { if (fail) throw new Error('x'); return { albums: [sp('1', 'One'), sp('2', 'Two')], more: null } })
      wrap(<SpotifyAlbums load={async () => ({ albums: [sp('1', 'One')], more })} />)
      await screen.findByText('One')
      await reachEnd()
      const retry = await screen.findByRole('button', { name: 'Try again' })
      expect(screen.getByText('One')).toBeInTheDocument()
      fail = false
      await userEvent.click(retry)
      // A fresh observer reports the end, still in view, at once.
      await reachEnd()
      expect(await screen.findByText('Two')).toBeInTheDocument()
    })
  })

  it('offers Try again after a failure', async () => {
    let fail = true
    const load = vi.fn(async () => { if (fail) throw new Error('x'); return { albums: [sp('1', 'Back')] } })
    wrap(<SpotifyAlbums load={load} />)
    expect(await screen.findByTestId('catalog-error')).toHaveTextContent("Couldn't load albums.")
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Back')).toBeInTheDocument()
  })
})

describe('SearchMore (#397)', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })
  const more = albums => ({ name: 'Spotify', albums, artists: vi.fn(), labels: null })

  it('keeps the last results on screen, dimmed, while a new search runs', async () => {
    let answer
    const albums = vi.fn(text => (text === 'moreau' ? Promise.resolve([sp('n1', 'Premier Étage')]) : new Promise(r => { answer = r })))
    const ctx = wrap(<SearchMore kind="albums" query="moreau" />, { more: more(albums) })
    await act(async () => { vi.advanceTimersByTime(400) })
    await screen.findByText('Premier Étage')
    ctx.rerender(<SearchMore kind="albums" query="moreau f" />)
    expect(screen.getByTestId('search-more-stale')).toHaveAttribute('aria-busy', 'true')
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(screen.queryByTestId('search-more-loading')).toBeNull()
    await act(async () => { answer([sp('n2', 'Rez')]) })
    expect(await screen.findByText('Rez')).toBeInTheDocument()
  })

  it('coming back to a search already answered shows it at once, without searching again', async () => {
    const albums = vi.fn(async () => [sp('n9', 'Seen Before')])
    const value = { name: 'Spotify', albums, artists: vi.fn(), labels: null }
    const first = wrap(<SearchMore kind="albums" query="seen" />, { more: value })
    await act(async () => { vi.advanceTimersByTime(400) })
    await screen.findByText('Seen Before')
    first.rerender(<div />)
    first.rerender(<SearchMore kind="albums" query="seen" />)
    expect(screen.getByText('Seen Before')).toBeInTheDocument()
    expect(screen.queryByTestId('search-more-loading')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(albums).toHaveBeenCalledTimes(1)
  })

  it('offers Try again after a failure', async () => {
    const albums = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce([sp('n2', 'Rez')])
    wrap(<SearchMore kind="albums" query="rez" />, { more: more(albums) })
    await act(async () => { vi.advanceTimersByTime(400) })
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(await screen.findByText('Rez')).toBeInTheDocument()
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

  it('pins a slim header with the name once it scrolls away, like the album page (#565)', async () => {
    const artist = vi.fn(async () => ({ artist: { id: 'J1', name: 'Jeanne Moreau', image_url: null }, albums: [sp('j1', 'Jules et Jim', 'album', 'Jeanne Moreau')] }))
    wrap(<SpotifyGroupPage kind="artist" id="J1" name="Jeanne Moreau" onBack={() => {}} />, { catalog: { artist } })
    await screen.findByText('Jules et Jim')
    const compact = screen.getByTestId('group-compact-header')
    expect(compact).toHaveAttribute('aria-hidden', 'true')
    const pane = screen.getByTestId('group-page-scroll')
    expect(pane.contains(compact)).toBe(false)
    const heading = screen.getByRole('heading', { name: 'Jeanne Moreau' })
    pane.getBoundingClientRect = () => ({ top: 44, bottom: 852, left: 0, right: 393, width: 393, height: 808 })
    heading.getBoundingClientRect = () => ({ top: 30, bottom: 54, left: 0, right: 393, width: 393, height: 24 })
    act(() => {
      pane.scrollTop = 300
      pane.dispatchEvent(new Event('scroll'))
    })
    expect(compact).not.toHaveAttribute('aria-hidden')
    expect(within(compact).getByText('Jeanne Moreau')).toBeInTheDocument()
  })

  it('counts with a + while the label has more pages to load (#562)', async () => {
    const label = vi.fn(async () => ({ albums: [sp('x', 'Nocturnes', 'album', 'Élodie')], more: async () => ({ albums: [], more: null }) }))
    wrap(<SpotifyGroupPage kind="label" name="Maison Bleue" onBack={() => {}} />, { catalog: { label } })
    expect(await screen.findByText('Not in your library · 1+ albums')).toBeInTheDocument()
  })
})
