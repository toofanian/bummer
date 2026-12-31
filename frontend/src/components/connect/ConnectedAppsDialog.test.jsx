import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const oauth = vi.hoisted(() => ({ listGrants: vi.fn(), revokeGrant: vi.fn() }))
vi.mock('../../supabaseClient', () => ({ default: { auth: { oauth } } }))
const apiFetch = vi.hoisted(() => vi.fn())
vi.mock('../../api', () => ({ apiFetch }))

import { ConnectedApps } from './ConnectedAppsDialog'

const json = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
const GRANT = { client: { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, scopes: [], granted_at: '2026-12-25T10:00:00Z' }
const CHANGE = { id: 'ch1', client_id: 'c1', client_name: null, tool: 'tag_albums', summary: 'Tagged 3 albums "DC"', album_count: 3, created_at: new Date().toISOString(), undone_at: null }

describe('Connected apps (#453)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    oauth.listGrants.mockResolvedValue({ data: [GRANT], error: null })
    oauth.revokeGrant.mockResolvedValue({ data: {}, error: null })
  })

  it('shows the server URL, the apps and their changes', async () => {
    apiFetch.mockImplementation(() => json({ changes: [CHANGE] }))
    render(<ConnectedApps session={{}} />)
    expect(screen.getByTestId('mcp-server-url')).toHaveTextContent(/\/api\/mcp$/)
    expect(await screen.findByText('Claude')).toBeInTheDocument()
    const change = await screen.findByTestId('ai-change')
    // The app's name comes from its grant when the change has none.
    expect(within(change).getByText(/^Claude · /)).toBeInTheDocument()
  })

  it('Disconnect revokes the grant and removes the app', async () => {
    apiFetch.mockImplementation(() => json({ changes: [] }))
    render(<ConnectedApps session={{}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await waitFor(() => expect(screen.getByText('No apps connected')).toBeInTheDocument())
    expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: 'c1' })
  })

  it('Undo reverses a change, reloads the library and the list', async () => {
    const undone = { ...CHANGE, undone_at: new Date().toISOString() }
    let list = [CHANGE]
    apiFetch.mockImplementation((path, opts) => {
      if (opts?.method === 'POST') { list = [undone]; return json({ undone: 'ch1' }) }
      return json({ changes: list })
    })
    const onLibraryChanged = vi.fn()
    render(<ConnectedApps session={{}} onLibraryChanged={onLibraryChanged} />)
    fireEvent.click(await screen.findByRole('button', { name: /Undo: Tagged 3 albums/ }))
    expect(await screen.findByText('Undone')).toBeInTheDocument()
    expect(apiFetch).toHaveBeenCalledWith('/mcp/changes/ch1/undo', { method: 'POST' }, {})
    expect(onLibraryChanged).toHaveBeenCalled()
  })

  it('a refused undo says why on its row', async () => {
    apiFetch.mockImplementation((path, opts) => opts?.method === 'POST'
      ? json({ detail: 'The tag was deleted', code: 'undo_conflict' }, 409)
      : json({ changes: [CHANGE] }))
    render(<ConnectedApps session={{}} />)
    fireEvent.click(await screen.findByRole('button', { name: /Undo:/ }))
    expect(await screen.findByText('The tag was deleted')).toBeInTheDocument()
  })

  it('empty states', async () => {
    oauth.listGrants.mockResolvedValue({ data: [], error: null })
    apiFetch.mockImplementation(() => json({ changes: [] }))
    render(<ConnectedApps session={{}} />)
    expect(await screen.findByText('No apps connected')).toBeInTheDocument()
    expect(await screen.findByText('No changes yet')).toBeInTheDocument()
  })
})
