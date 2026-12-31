// Album search and discovery (#365, #397), end to end through the real App,
// the demo backend and a fake MusicBrainz client: search all music from the
// Library, open an artist who isn't in the library, open one of their
// albums, add it, and find it in the library.
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'

const demo = vi.hoisted(() => ({ backend: null }))

const mb = vi.hoisted(() => {
  const artist = { id: 'mb:11111111-1111-4111-8111-111111111111', name: 'Moreau & Fils' }
  const album = (n, name) => ({
    service_id: `mb:2222222${n}-2222-4222-8222-222222222222`,
    name,
    artists: [artist],
    release_date: '1968',
    release_date_precision: 'year',
    total_tracks: null,
    image_url: null,
    album_type: 'album',
    label: null,
    genres: [],
    source: 'musicbrainz',
  })
  const albums = [album(1, 'Premier Étage'), album(2, 'Rez-de-chaussée')]
  return {
    albums,
    client: {
      searchAlbums: vi.fn(async () => albums),
      searchArtists: vi.fn(async name => [{ id: 'mb:33333333-3333-4333-8333-333333333333', name }]),
      searchLabels: vi.fn(async () => []),
      getArtistAlbums: vi.fn(async () => albums),
      getLabelAlbums: vi.fn(async () => []),
      getAlbum: vi.fn(async mbid => {
        const a = albums.find(x => x.service_id === `mb:${mbid}`)
        return { album: { ...a, label: 'Hinterland', total_tracks: 2 }, tracks: [], links: [{ service: 'bandcamp', url: 'https://moreau.bandcamp.com/album/x' }] }
      }),
    },
  }
})

vi.mock('./lib/musicbrainz', async importOriginal => ({ ...(await importOriginal()), musicbrainz: mb.client }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'
import { STARTER_KEY } from './demo/starterAlbum'

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

let harness

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
})

const nav = () => within(document.querySelector('nav'))

it('Library search lists more albums on Spotify; + saves one in Spotify and the library (#397)', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), 'trio garance')
  expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
  const tile = (await screen.findAllByTestId(/^spotify-album-/))[0]
  const albumId = tile.getAttribute('data-testid').replace('spotify-album-', '')
  expect(demo.backend.state.albums.some(a => a.service_id === albumId)).toBe(false)
  await user.click(within(tile).getByRole('button', { name: /^Add .* to library$/ }))
  await waitFor(() => expect(demo.backend.state.albums[0].service_id).toBe(albumId))
  expect(harness.calls.some(c => c.method === 'POST' && c.path === `/library/spotify-albums/${albumId}`)).toBe(true)
  // Now it's yours: listed under Your library, not again under More on Spotify.
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument())
  expect(screen.getByTestId(`library-row-${albumId}`)).toBeInTheDocument()
  expect(screen.queryByTestId(`spotify-album-${albumId}`)).toBeNull()
  expect(mb.client.searchAlbums).not.toHaveBeenCalled()
})

it('+ in Library search drops the keyboard and stores the library later, at the latest when the app is hidden (#496)', async () => {
  // The browser never goes idle here, so only hiding the app writes.
  window.requestIdleCallback = vi.fn(() => 1)
  window.cancelIdleCallback = vi.fn()
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  const input = screen.getByPlaceholderText('Search…')
  await user.type(input, 'trio garance')
  expect(input).toHaveFocus()
  const tile = (await screen.findAllByTestId(/^spotify-album-/))[0]
  const albumId = tile.getAttribute('data-testid').replace('spotify-album-', '')
  const cached = () => (JSON.parse(localStorage.getItem('bsi_albums_cache'))?.albums ?? []).some(a => a.service_id === albumId)
  // fireEvent: like iOS Safari, a tap on a button leaves focus where it was.
  fireEvent.click(within(tile).getByRole('button', { name: /^Add .* to library$/ }))
  // The search field lets go, so the next swipe scrolls (no keyboard to close first).
  expect(input).not.toHaveFocus()
  await waitFor(() => expect(demo.backend.state.albums[0].service_id).toBe(albumId))
  await waitFor(() => expect(screen.getByTestId(`library-row-${albumId}`)).toBeInTheDocument())
  // Not written in the middle of the tap...
  expect(cached()).toBe(false)
  // ...but kept if the app is closed right away.
  window.dispatchEvent(new Event('pagehide'))
  expect(cached()).toBe(true)
  delete window.requestIdleCallback
  delete window.cancelIdleCallback
})

it('finds an artist in the catalogue, opens their album and adds it to the library', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.click(screen.getByRole('tab', { name: 'Artists' }))
  await user.type(screen.getByPlaceholderText('Search…'), 'moreau')

  await user.click(await screen.findByRole('button', { name: /Moreau & Fils/ }))
  const artistPage = await screen.findByTestId('spotify-group-page')
  expect(within(artistPage).getByRole('heading', { name: 'Moreau & Fils', level: 2 })).toBeInTheDocument()

  const tile = (await within(artistPage).findAllByTestId(/^spotify-album-/))[0]
  const albumId = tile.getAttribute('data-testid').replace('spotify-album-', '')
  expect(demo.backend.state.albums.some(a => a.service_id === albumId)).toBe(false)
  await user.click(within(tile).getByRole('button', { name: /^Add .* to library$/ }).parentElement)

  const albumPage = await screen.findByTestId('album-page')
  // Back names the page it returns to.
  expect(within(albumPage).getByRole('button', { name: 'Back' })).toHaveTextContent('Artist')
  // Details fetched from the catalog: the label.
  await within(albumPage).findByText('Hinterland')
  expect(await within(albumPage).findByRole('link', { name: 'Bandcamp' })).toHaveAttribute('href', 'https://moreau.bandcamp.com/album/x')
  await user.click(within(albumPage).getByRole('button', { name: 'Add to library' }))

  await waitFor(() => expect(within(albumPage).queryByRole('button', { name: 'Add to library' })).toBeNull())
  expect(within(albumPage).getByText('Your library')).toBeInTheDocument()
  expect(demo.backend.state.savedAlbums.some(a => a.service_id === albumId && a.label === 'Hinterland')).toBe(true)
  expect(harness.calls.some(c => c.method === 'POST' && c.path === '/library/albums')).toBe(true)
  // A Spotify artist's page lists their albums from MusicBrainz, found by name.
  expect(mb.client.searchArtists).toHaveBeenCalledWith('Moreau & Fils')
})

it('shows a library artist’s other albums from the catalogue', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  const lila = demo.backend.state.albums.find(a => a.artists.some(x => x.name === 'Lila Moreau'))
  await user.type(screen.getByPlaceholderText('Search…'), lila.name)
  await user.click(await screen.findByTestId(`library-row-${lila.service_id}`))
  const albumPage = await screen.findByTestId('album-page')
  await user.click(within(albumPage).getByText('Lila Moreau'))

  const page = await screen.findByTestId('group-page')
  mb.client.getArtistAlbums.mockResolvedValueOnce([
    { ...mb.albums[0], service_id: 'mb:44444444-4444-4444-8444-444444444444', name: lila.name, artists: [{ id: 'mb:x', name: 'Lila Moreau' }] },
    mb.albums[1],
  ])
  await user.click(within(page).getByRole('radio', { name: 'All' }))
  expect(await within(page).findByLabelText(`${lila.name} is in your library`)).toBeInTheDocument()
  expect(within(page).getAllByRole('button', { name: /^Add .* to library$/ }).length).toBeGreaterThan(0)
  expect(mb.client.searchArtists).toHaveBeenCalledWith('Lila Moreau')
  expect(mb.client.getArtistAlbums).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333')
})

// With Spotify connected (#397): an album Spotify has is saved there too and
// becomes the Spotify album, one copy; Remove takes it out of Spotify again.
it('saves an album Spotify has in Spotify, as one copy, and removes it again', async () => {
  const SPOTIFY_ID = '7xYzSpotifyAlbumId0001'
  mb.client.getAlbum.mockImplementation(async mbid => {
    const a = mb.albums.find(x => x.service_id === `mb:${mbid}`)
    return {
      album: { ...a, label: 'Hinterland', total_tracks: 2 },
      tracks: [],
      links: [{ service: 'spotify', url: `https://open.spotify.com/album/${SPOTIFY_ID}` }],
      barcode: '123456789012',
    }
  })
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.click(screen.getByRole('tab', { name: 'Artists' }))
  await user.type(screen.getByPlaceholderText('Search…'), 'moreau')
  await user.click(await screen.findByRole('button', { name: /Moreau & Fils/ }))
  const artistPage = await screen.findByTestId('spotify-group-page')
  const tile = (await within(artistPage).findAllByTestId(/^spotify-album-/))[0]
  await user.click(within(tile).getByRole('button', { name: /^Add .* to library$/ }).parentElement)
  const albumPage = await screen.findByTestId('album-page')
  await within(albumPage).findByText('Hinterland')
  await user.click(within(albumPage).getByRole('button', { name: 'Add to library' }))

  await waitFor(() => expect(harness.calls.some(c => c.method === 'POST' && c.path === '/library/albums')).toBe(true))
  // The page follows the album to its Spotify id.
  await waitFor(() => expect(screen.getByTestId('album-page')).toHaveTextContent('Your library'))
  const save = harness.calls.find(c => c.method === 'POST' && c.path === '/library/albums')
  expect(save.body).toMatchObject({ spotify_id: SPOTIFY_ID, barcode: '123456789012' })
  // One copy: the Spotify album in the synced library, nothing kept aside.
  expect(demo.backend.state.albums[0].service_id).toBe(SPOTIFY_ID)
  expect(demo.backend.state.savedAlbums ?? []).toEqual([])

  const savedPage = screen.getByTestId('album-page')
  await user.click(within(savedPage).getByRole('button', { name: 'Remove from library' }))
  await user.click(within(savedPage).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(harness.calls.some(c => c.method === 'DELETE' && c.path === `/library/albums/${SPOTIFY_ID}`)).toBe(true))
  expect(demo.backend.state.albums.some(a => a.service_id === SPOTIFY_ID)).toBe(false)
})

it('a new account gets the usual app, empty, and saves from More music (#397)', async () => {
  demo.backend.startNew()
  localStorage.removeItem('spotify_client_id')
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  // The same controls as a full library, with nothing in it.
  expect(await screen.findByRole('complementary', { name: 'Filter' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Search albums' })).toBeNull()
  expect(screen.queryByText(/Spotify library/)).toBeNull()
  await user.type(screen.getByPlaceholderText('Search…'), 'moreau')
  expect(screen.getByRole('heading', { name: 'More music' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Your library' })).toBeNull()
  const tile = await screen.findByTestId(`spotify-album-${mb.albums[0].service_id}`)
  await user.click(within(tile).getByRole('button', { name: `Add ${mb.albums[0].name} to library` }))
  await waitFor(() => expect(demo.backend.state.savedAlbums.map(a => a.service_id)).toEqual([mb.albums[0].service_id, STARTER_KEY]))
  expect(screen.queryByText('Choose your music service')).toBeNull()
})

it('just after connecting Spotify, asks once to add the saved albums there (#397)', async () => {
  demo.backend.startNew()
  const artists = [{ id: 'mb:a', name: 'Moreau & Fils' }]
  demo.backend.handle('POST', '/library/albums', { album: { service_id: 'mb:1', name: 'Premier Étage', artists }, spotify_id: '4sb0eMpDn3upAFfyi4q2rw' })
  demo.backend.handle('POST', '/library/albums', { album: { service_id: 'mb:2', name: 'Rez-de-chaussée', artists } })
  demo.backend.handle('POST', '/auth/spotify-token', { client_id: 'demo-client-id', access_token: 'a', refresh_token: 'r', expires_in: 3600 })
  localStorage.setItem('bummer_offer_spotify_add', '1')
  render(<App />)
  const user = userEvent.setup()
  await screen.findByText('Add your 2 saved albums to your Spotify library too?')
  expect(localStorage.getItem('bummer_offer_spotify_add')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.queryByText(/saved albums to your Spotify/)).toBeNull())
  // Abbey Road, which every account starts with, stays out of it.
  expect(demo.backend.state.savedAlbums.map(a => a.service_id)).toEqual(['mb:2', STARTER_KEY])
  expect(demo.backend.state.albums.map(a => a.service_id)).toEqual(['4sb0eMpDn3upAFfyi4q2rw'])
  await user.click(nav().getByRole('button', { name: 'Library' }))
  expect(await screen.findAllByText('Premier Étage')).not.toHaveLength(0)
  expect(screen.getAllByText('Rez-de-chaussée')).not.toHaveLength(0)
})

it('does not ask when nothing was saved before connecting, Abbey Road included (#397)', async () => {
  demo.backend.startNew()
  demo.backend.handle('POST', '/auth/spotify-token', { client_id: 'demo-client-id', access_token: 'a', refresh_token: 'r', expires_in: 3600 })
  localStorage.setItem('bummer_offer_spotify_add', '1')
  render(<App />)
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await waitFor(() => expect(localStorage.getItem('bummer_offer_spotify_add')).toBeNull())
  expect(screen.queryByText(/to your Spotify library too/)).toBeNull()
})

it('starting empty, then connecting a Spotify library that has a saved album: one copy, tags kept, then asks about the rest (#397)', async () => {
  demo.backend.startNew()
  const artists = [{ id: 'mb:a', name: 'Moreau & Fils' }]
  demo.backend.handle('POST', '/library/albums', { album: { service_id: 'mb:1', name: 'Premier Étage', artists } })
  demo.backend.handle('POST', '/library/albums', { album: { service_id: 'mb:2', name: 'Rez-de-chaussée', artists } })
  const tag = demo.backend.handle('POST', '/collections', { name: 'Late night' }).body
  demo.backend.handle('POST', `/collections/${tag.id}/albums`, { service_id: 'mb:1' })
  demo.backend.handle('PUT', '/metadata/mb:1/rotation', { rotation: 'core' })
  // Their Spotify library: 70 albums, one of them "Premier Étage" (remastered).
  const spotify = (i, name, artist = `Artist ${i}`) => ({
    service_id: `sp${String(i).padStart(20, '0')}`, name, artists: [{ id: `a${i}`, name: artist }],
    release_date: '1970', total_tracks: 8, image_url: null, added_at: '2026-01-01T00:00:00Z',
  })
  const SP = spotify(0, 'Premier Étage (Remastered 2011)', 'Moreau & Fils')
  demo.backend.state.albums = [SP, ...Array.from({ length: 69 }, (_, i) => spotify(i + 1, `Record ${i + 1}`))]
  demo.backend.handle('POST', '/auth/spotify-token', { client_id: 'demo-client-id', access_token: 'a', refresh_token: 'r', expires_in: 3600 })
  localStorage.setItem('bummer_offer_spotify_add', '1')
  render(<App />)
  const user = userEvent.setup()
  // Asked only about the album Spotify's library doesn't already have.
  await screen.findByText('Add your 1 saved album to your Spotify library too?')
  expect(demo.backend.state.savedAlbums.map(a => a.service_id)).toEqual(['mb:2', STARTER_KEY])
  await user.click(screen.getByRole('button', { name: 'Not now' }))
  // Not now: it stays in Bummer, and isn't asked again.
  expect(localStorage.getItem('bummer_offer_spotify_add')).toBeNull()
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), 'premier')
  // One copy, the Spotify one, with the tag and rotation it had.
  const row = await screen.findByTestId(`library-row-${SP.service_id}`)
  expect(document.querySelectorAll('[data-testid^="library-row-"]')).toHaveLength(1)
  expect(screen.queryByTestId('library-row-mb:1')).toBeNull()
  expect(demo.backend.state.collectionAlbums[tag.id]).toEqual([SP.service_id])
  expect(demo.backend.state.rotations).toMatchObject({ [SP.service_id]: 'core' })
  expect(demo.backend.state.rotations['mb:1']).toBeUndefined()
  await user.click(within(row).getAllByText(/Premier Étage/)[0])
  const page = await screen.findByTestId('album-page')
  expect(within(page).getAllByText('Late night').length).toBeGreaterThan(0)
})
