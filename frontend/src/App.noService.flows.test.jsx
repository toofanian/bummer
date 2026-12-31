// No streaming service connected (#397), end to end through the real App and
// the demo backend: the app opens without the setup, makes no Spotify-backed
// calls, and the player invites connecting a service.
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
  sessionStorage.clear()
  harness = installDemoFetch(demo.backend)
  demo.backend.state.spotifyConnected = false
  demo.backend.state.spotifyClientId = null
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

const SPOTIFY_BACKED = [/^\/playback\//, /^\/library\/sync/, /^\/home\/history\/sync/, /^\/library\/artist-images/, /^\/library\/artist-genres/]

it('opens straight into the app and makes no Spotify-backed calls', async () => {
  render(<App />)
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  expect(screen.queryByTestId('step-why')).toBeNull()
  await screen.findAllByText('Connect a streaming service to play')
  // Let polling and background work run a moment.
  await new Promise(r => setTimeout(r, 300))
  const spotifyCalls = harness.calls.filter(c => SPOTIFY_BACKED.some(re => re.test(c.path)))
  expect(spotifyCalls).toEqual([])
})

it('Play in the player opens the setup, and Cancel comes back to the app', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  const bar = screen.getByRole('region', { name: 'Playback bar' })
  await user.click(within(bar).getByRole('button', { name: 'Play' }))
  expect(await screen.findByTestId('step-why')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  expect(screen.queryByTestId('step-why')).toBeNull()
})

it('Play on an album opens the setup and remembers the album to come back to', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  const album = demo.backend.state.albums[0]
  await user.click(within(document.querySelector('nav')).getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), album.name)
  await user.click(await screen.findByTestId(`library-row-${album.service_id}`))
  const page = await screen.findByTestId('album-page')
  await user.click(within(page).getAllByRole('button', { name: /^Play/ })[0])
  expect(await screen.findByTestId('step-why')).toBeInTheDocument()
  expect(sessionStorage.getItem('bummer_connect_return')).toBe(album.service_id)
})

it('Settings connects a streaming service (#433)', async () => {
  render(<App />)
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
  await user.click(within(document.querySelector('nav')).getByRole('button', { name: 'Settings' }))
  await user.click(await screen.findByRole('button', { name: /^streaming service/i }))
  expect(await screen.findByTestId('step-why')).toBeInTheDocument()
})

it('Settings disconnects Spotify: the library stays, Spotify calls stop (#433)', async () => {
  demo.backend.state.spotifyConnected = true
  demo.backend.state.spotifyClientId = 'demo-client-id'
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload, pathname: '/', search: '', hash: '' })
  try {
    render(<App />)
    const user = userEvent.setup()
    await waitFor(() => expect(document.querySelector('nav')).not.toBeNull())
    await user.click(within(document.querySelector('nav')).getByRole('button', { name: 'Settings' }))
    const row = await screen.findByRole('button', { name: /^streaming service/i })
    await user.click(row)
    await user.click(screen.getByRole('button', { name: 'Disconnect' }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(demo.backend.state.spotifyConnected).toBe(false)
    expect(localStorage.getItem('spotify_client_id')).toBeNull()
    expect(demo.backend.state.albums.length).toBeGreaterThan(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
