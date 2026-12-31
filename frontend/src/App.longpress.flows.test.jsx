// The long-press album menu (#348), end to end through the real App and the demo
// backend. jsdom has no long touch, so these open the menu with a right
// click, which takes the same path once the press fires (useLongPress has
// the timing tests).
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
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
  localStorage.setItem('library_view_mode', 'grid')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
})

const state = () => demo.backend.state
const albumNamed = name => state().albums.find(a => a.name === name)
const menuItems = menu => within(menu).getAllByRole('menuitem').map(b => b.getAttribute('aria-label'))

async function libraryTile(title) {
  const user = userEvent.setup()
  await user.click((await screen.findAllByRole('button', { name: 'Library' }, { timeout: 3000 }))[0])
  await user.type(screen.getByPlaceholderText('Search…'), title)
  const tile = await screen.findByTestId(`library-tile-${albumNamed(title).service_id}`, {}, { timeout: 3000 })
  return { user, tile }
}

async function openMenu(user, el) {
  await user.pointer({ keys: '[MouseRight]', target: el })
}

describe('album tile menu', () => {
  it('opens from a Library tile and goes to the label', async () => {
    render(<App />)
    const album = albumNamed('Quarry')
    const { user, tile } = await libraryTile('Quarry')
    await openMenu(user, tile)
    const menu = await screen.findByRole('menu', { name: 'Quarry' })
    expect(menuItems(menu)).toEqual(['Play', 'Set rotation', 'Tags', 'Go to artist', 'Go to label', 'Copy link', 'Remove from library'])
    expect(screen.queryByTestId('album-page')).toBeNull()
    await user.click(within(menu).getByRole('menuitem', { name: 'Go to label' }))
    await screen.findByRole('heading', { name: album.label, level: 2 })
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Quarry' })).toBeNull())
  })

  it('copies the album link from the menu, with no pop-up (#393)', async () => {
    render(<App />)
    const album = albumNamed('Quarry')
    const { user, tile } = await libraryTile('Quarry')
    await openMenu(user, tile)
    await user.click(within(await screen.findByRole('menu', { name: 'Quarry' })).getByRole('menuitem', { name: 'Copy link' }))
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe(`https://open.spotify.com/album/${album.service_id}`))
    expect(screen.queryByText('Link copied')).toBeNull()
    expect(await navigator.clipboard.readText()).toBe(`https://open.spotify.com/album/${album.service_id}`)
  })

  it('plays the album from the menu', async () => {
    render(<App />)
    const album = albumNamed('Quarry')
    const { user, tile } = await libraryTile('Quarry')
    await openMenu(user, tile)
    await user.click(within(await screen.findByRole('menu', { name: 'Quarry' })).getByRole('menuitem', { name: 'Play' }))
    await waitFor(() => expect(harness.callsTo('PUT', '/playback/play').at(-1).body).toEqual({ context_uri: `spotify:album:${album.service_id}` }))
  })

  it('opens the tag picker for the album', async () => {
    render(<App />)
    const { user, tile } = await libraryTile('Quarry')
    await openMenu(user, tile)
    await user.click(within(await screen.findByRole('menu', { name: 'Quarry' })).getByRole('menuitem', { name: 'Tags' }))
    within(await screen.findByRole('dialog', { name: 'Tags for Quarry' })).getByPlaceholderText('Search tags')
  })

  it('sets rotation from a Home tile', async () => {
    render(<App />)
    const tile = (await screen.findAllByTestId(/^album-item-/, {}, { timeout: 3000 }))[0]
    const id = tile.dataset.testid.replace('album-item-', '')
    const name = state().albums.find(a => a.service_id === id).name
    const user = userEvent.setup()
    await openMenu(user, tile)
    await user.click(within(await screen.findByRole('menu', { name })).getByRole('menuitem', { name: 'Set rotation' }))
    const rotation = await screen.findByRole('menu', { name: 'Rotation' })
    await user.click(within(rotation).getByRole('menuitemradio', { name: 'Niche' }))
    await waitFor(() => expect(harness.callsTo('PUT', `/metadata/${id}/rotation`).at(-1).body).toEqual({ rotation: 'situational' }))
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Rotation' })).toBeNull())
  })
})
