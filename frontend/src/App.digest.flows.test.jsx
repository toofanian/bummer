// Digest's Library Changes marks each album as played, tagged and in rotation
// (#469), end to end through the real App and the demo backend.
import { configure, render, screen, waitFor } from '@testing-library/react'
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
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('Digest library changes', () => {
  it('shows the rotation an added album was given, loading rotations for Digest', async () => {
    const state = demo.backend.state
    const addedId = [...state.libraryChanges]
      .sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1))
      .flatMap(r => r.added_ids)[0]
    const album = state.albums.find(a => a.service_id === addedId)
    state.rotations = { ...(state.rotations || {}), [addedId]: 'core' }

    render(<App />)
    const user = userEvent.setup()
    await user.click((await screen.findAllByRole('button', { name: 'Digest' }))[0])
    // The album's title can also be on screen outside Digest (Home) until
    // Digest renders, so wait for the copy inside a Digest row.
    const row = await waitFor(() => {
      const found = screen.getAllByText(album.name)
        .map(el => el.closest('[data-curation]'))
        .find(Boolean)
      expect(found).toBeTruthy()
      return found
    })
    await waitFor(() => expect(row.querySelector('[data-mark="rotation"]').dataset.on).toBe('true'))
    expect(row.querySelector('[data-rotation-symbol="core"]')).not.toBeNull()
  })
})
