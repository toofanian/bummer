// Collections and folders, end to end through the real App and the demo
// backend: create, rename, describe, delete, add albums, reorder and file in
// folders, including what the UI does when the server refuses a change.
import { render, screen, waitFor, within } from '@testing-library/react'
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

const state = () => demo.backend.state
const collectionNamed = name => state().collections.find(c => c.name === name)
const albumNamed = name => state().albums.find(a => a.name === name)
const membersOf = name => {
  const c = collectionNamed(name)
  return c ? (state().collectionAlbums[c.id] || []) : []
}

async function goTo(tab) {
  const user = userEvent.setup()
  await user.click((await screen.findAllByRole('button', { name: tab }, { timeout: 3000 }))[0])
  return user
}

async function openLibraryAndFind(title) {
  const user = await goTo('Library')
  await user.type(screen.getByPlaceholderText('Search…'), title)
  const cell = await screen.findByRole('cell', { name: title }, { timeout: 3000 })
  return { user, row: cell.closest('tr') }
}

async function openCollections() {
  const user = await goTo('Collections')
  await screen.findByRole('button', { name: 'Open folder Moods' }, { timeout: 3000 })
  return user
}

function card(name) {
  const re = new RegExp(`(^|\\s)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  return within(screen.getByTestId('collections-content')).queryByRole('button', { name: re })
}

describe('collection picker', () => {
  it('"Create" in the picker makes the collection and adds the selected album to it', async () => {
    render(<App />)
    const { user, row } = await openLibraryAndFind('Bootleg')
    await user.click(within(row).getByRole('button', { name: 'Add to collection' }))
    await user.click(screen.getByRole('button', { name: 'Add to Collection' }))
    const picker = screen.getByRole('listbox', { name: 'Collection picker' })
    await user.type(within(picker).getByPlaceholderText('Search or create collection...'), 'Late night drives')
    await user.click(within(picker).getByRole('option', { name: 'Create "Late night drives"' }))

    await waitFor(() => expect(collectionNamed('Late night drives')).toBeTruthy())
    await waitFor(() => expect(membersOf('Late night drives')).toEqual([albumNamed('Bootleg').service_id]))
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Collection picker' })).not.toBeInTheDocument())
    expect(within(row).getByRole('button', { name: '1 collections' })).toBeInTheDocument()
  })
})
