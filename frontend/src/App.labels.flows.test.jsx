// Labels, end to end through the real App and the demo backend: rename and
// merge (saved as aliases), undo, "Make a collection", and failures.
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

// Each test drives the whole App. On a busy CI runner one can take several
// seconds, so give them room instead of failing at the 5 s / 1 s defaults.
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

const state = () => demo.backend.state

async function openLabel(name) {
  const user = userEvent.setup()
  await user.click((await screen.findAllByRole('button', { name: 'Library' }, { timeout: 3000 }))[0])
  await user.click(await screen.findByRole('tab', { name: /^Labels \(\d+\)$/ }, { timeout: 3000 }))
  await user.click(await screen.findByTestId(`label-row-${name}`, {}, { timeout: 3000 }))
  await screen.findByRole('heading', { name, level: 2 })
  return user
}

async function rename(user, next) {
  await user.click(screen.getByRole('button', { name: 'Label options' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename…' }))
  const input = screen.getByRole('textbox', { name: 'New label name' })
  await user.clear(input)
  await user.type(input, next)
  await user.click(screen.getByRole('button', { name: 'Save' }))
}

describe('label aliases', () => {
  it('rename saves an alias and the page follows the new name', async () => {
    render(<App />)
    const user = await openLabel('Blue Lantern')
    await rename(user, 'Blue Lantern Records')
    expect(await screen.findByRole('heading', { name: 'Blue Lantern Records', level: 2 })).toBeInTheDocument()
    await waitFor(() => expect(Object.values(state().labelAliases)).toContain('Blue Lantern Records'))
  })

  it('a rename the server refuses is undone', async () => {
    harness.fail('PUT', '/labels/aliases/.+')
    render(<App />)
    const user = await openLabel('Blue Lantern')
    await rename(user, 'Blue Lantern Records')
    await waitFor(() => expect(harness.callsTo('PUT', '/labels/aliases/.+')).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: '← Back' }))
    expect(await screen.findByTestId('label-row-Blue Lantern')).toBeInTheDocument()
    expect(screen.queryByTestId('label-row-Blue Lantern Records')).not.toBeInTheDocument()
    expect(Object.values(state().labelAliases)).not.toContain('Blue Lantern Records')
  })

  it('merge folds one label into another, and undo splits it back out', async () => {
    render(<App />)
    const user = await openLabel('Driftwood Records')
    await user.click(screen.getByRole('button', { name: 'Label options' }))
    await user.click(screen.getByRole('menuitem', { name: /Merge into/ }))
    const picker = screen.getByTestId('merge-picker')
    await user.type(within(picker).getByRole('textbox', { name: 'Search labels' }), 'Blue Lantern')
    await user.click(within(picker).getByRole('button', { name: 'Blue Lantern' }))
    await waitFor(() => expect(Object.values(state().labelAliases)).toContain('Blue Lantern'))

    if (screen.queryByRole('button', { name: '← Back' })) await user.click(screen.getByRole('button', { name: '← Back' }))
    expect(screen.queryByTestId('label-row-Driftwood Records')).not.toBeInTheDocument()
    await user.click(await screen.findByTestId('label-row-Blue Lantern'))
    expect(screen.getByTestId('label-stats')).toHaveTextContent('26 albums')

    await user.click(screen.getByRole('button', { name: 'Label options' }))
    await user.click(screen.getByRole('menuitem', { name: /Undo merge/ }))
    await waitFor(() => expect(Object.values(state().labelAliases)).not.toContain('Blue Lantern'))
    await waitFor(() => expect(screen.getByTestId('label-stats')).toHaveTextContent('14 albums'))
  })

  it('an undo the server refuses keeps the merge', async () => {
    render(<App />)
    const user = await openLabel('Driftwood Records')
    await user.click(screen.getByRole('button', { name: 'Label options' }))
    await user.click(screen.getByRole('menuitem', { name: /Merge into/ }))
    const picker = screen.getByTestId('merge-picker')
    await user.type(within(picker).getByRole('textbox', { name: 'Search labels' }), 'Blue Lantern')
    await user.click(within(picker).getByRole('button', { name: 'Blue Lantern' }))
    if (screen.queryByRole('button', { name: '← Back' })) await user.click(screen.getByRole('button', { name: '← Back' }))
    await user.click(await screen.findByTestId('label-row-Blue Lantern'))

    harness.fail('DELETE', '/labels/aliases/.+')
    await user.click(screen.getByRole('button', { name: 'Label options' }))
    await user.click(screen.getByRole('menuitem', { name: /Undo merge/ }))
    await waitFor(() => expect(harness.callsTo('DELETE', '/labels/aliases/.+')).toHaveLength(1))
    await waitFor(() => expect(screen.getByTestId('label-stats')).toHaveTextContent('26 albums'))
  })
})

describe('make a collection from a label', () => {
  it('creates a collection holding every album on the label', async () => {
    render(<App />)
    const user = await openLabel('Blue Lantern')
    await user.click(screen.getByRole('button', { name: 'Make a collection' }))
    expect(await screen.findByText(/Created “Blue Lantern”/)).toBeInTheDocument()
    const created = state().collections.find(c => c.name === 'Blue Lantern')
    expect(state().collectionAlbums[created.id]).toHaveLength(14)
    await user.click(screen.getByRole('button', { name: 'Open collection' }))
    expect(await screen.findByDisplayValue('Blue Lantern')).toBeInTheDocument()
    expect(screen.getByText('14 albums')).toBeInTheDocument()
  })

  it('says so when it fails', async () => {
    harness.fail('POST', '/collections/[^/]+/albums/bulk')
    render(<App />)
    const user = await openLabel('Blue Lantern')
    await user.click(screen.getByRole('button', { name: 'Make a collection' }))
    expect(await screen.findByText('Couldn’t create collection')).toBeInTheDocument()
  })
})
