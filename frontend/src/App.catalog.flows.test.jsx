// Album search and discovery (#365, #397), end to end through the real App,
// the demo backend and a fake MusicBrainz client: search all music from the
// Library, open an artist who isn't in the library, open one of their
// albums, add it, and find it in the library.
import { configure, render, screen, waitFor, within } from '@testing-library/react'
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
        return { album: { ...a, label: 'Hinterland', total_tracks: 2 }, tracks: [], links: [] }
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
