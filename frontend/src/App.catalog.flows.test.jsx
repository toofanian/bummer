// Spotify search and discovery (#365), end to end through the real App and
// the demo backend's fake catalog: search Spotify from the Library, open an
// artist who isn't in the library, open one of their albums, add it, and
// find it in the library.
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'

const demo = vi.hoisted(() => ({ backend: null }))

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

it('finds an artist on Spotify, opens their album and adds it to the library', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), 'moreau')
  await user.click(screen.getByRole('radio', { name: 'Spotify' }))

  await user.click(await screen.findByRole('button', { name: /Moreau & Fils.*Artist$/ }))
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
  expect(demo.backend.state.albums[0].service_id).toBe(albumId)
  expect(harness.calls.some(c => c.method === 'POST' && c.path === `/catalog/albums/${albumId}/save`)).toBe(true)
})

it('shows a library artist’s other albums on Spotify', async () => {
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
  await user.click(within(page).getByRole('radio', { name: 'All on Spotify' }))
  expect(await within(page).findByLabelText(`${lila.name} is in your library`)).toBeInTheDocument()
  expect(within(page).getAllByRole('button', { name: /^Add .* to library$/ }).length).toBeGreaterThan(0)
  expect(harness.calls.some(c => c.path === `/catalog/artists/${lila.artists[0].id}`)).toBe(true)
})
