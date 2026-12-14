// Demo mode end to end: the real App, the real useAuth hook, and every API
// call answered by the in-browser fake backend. No mocked responses here.
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, it, expect } from 'vitest'

const demo = vi.hoisted(() => ({ backend: null }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'
import { createDemoFetch } from './demo/install'

const realFetch = globalThis.fetch

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  globalThis.fetch = createDemoFetch({
    backend: demo.backend,
    apiBase: 'http://127.0.0.1:8000',
    realFetch: () => Promise.reject(new Error('demo mode must not reach the network')),
    delayMs: 0,
  })
})

afterEach(() => {
  globalThis.fetch = realFetch
  vi.restoreAllMocks()
  localStorage.clear()
})

it('opens straight into the demo account with the seeded library', async () => {
  render(<App />)
  expect(screen.queryByText(/sign in with google/i)).not.toBeInTheDocument()

  const recent = demo.backend.handle('GET', '/home').body.recently_played[0]
  expect((await screen.findAllByAltText(recent.name, {}, { timeout: 3000 })).length).toBeGreaterThan(0)

  await userEvent.click(screen.getAllByRole('button', { name: 'Library' })[0])
  const anyAlbum = demo.backend.state.albums.find(a => a.name === 'Crossings')
  await waitFor(() => expect(screen.getAllByText(anyAlbum.name).length).toBeGreaterThan(0), { timeout: 3000 })
})

it('shows the nested folders on the Collections tab', async () => {
  render(<App />)
  await userEvent.click((await screen.findAllByRole('button', { name: 'Collections' }))[0])
  expect((await screen.findAllByText('Moods', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  expect(screen.getAllByText('Empty folder').length).toBeGreaterThan(0)
})

it('Collections → Genres and Decades show read-only built-in bins (#260)', async () => {
  render(<App />)
  await userEvent.click((await screen.findAllByRole('button', { name: 'Collections' }))[0])
  await screen.findAllByText('Moods', {}, { timeout: 3000 })

  await userEvent.click(screen.getByRole('tab', { name: 'Genres' }))
  const jazz = await screen.findByText('Jazz', {}, { timeout: 3000 })
  expect(screen.getByText('Folk & Country')).toBeInTheDocument()
  expect(screen.queryByText('Moods')).not.toBeInTheDocument()

  await userEvent.click(jazz)
  expect(await screen.findByRole('heading', { name: 'Jazz' })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Play Karma Garden by Pharaoh Lumen' })).toBeInTheDocument()
  expect(screen.getAllByTestId('bin-divider').length).toBeGreaterThan(1)
  expect(screen.queryByPlaceholderText('Add a description…')).not.toBeInTheDocument()
  expect(screen.queryByRole('columnheader')).not.toBeInTheDocument()

  await userEvent.click(screen.getByText('← Back'))
  expect(screen.getByRole('tab', { name: 'Genres' })).toHaveAttribute('aria-selected', 'true')

  await userEvent.click(screen.getByRole('tab', { name: 'Decades' }))
  expect(await screen.findByText('1970s')).toBeInTheDocument()
  expect(screen.getByText('2010s')).toBeInTheDocument()
})
