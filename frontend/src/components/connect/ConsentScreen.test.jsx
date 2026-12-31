import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const oauth = vi.hoisted(() => ({
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
}))
vi.mock('../../supabaseClient', () => ({ default: { auth: { oauth } } }))

import ConsentScreen from './ConsentScreen'

const DETAILS = {
  authorization_id: 'auth-1',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  client: { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' },
  user: { id: 'u1', email: 'me@example.com' },
  scope: 'openid',
}

describe('ConsentScreen (#453)', () => {
  let assign
  beforeEach(() => {
    vi.clearAllMocks()
    assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign, pathname: '/oauth/consent', search: '?authorization_id=auth-1' } })
  })

  it('shows who is asking, where it sends you back to, and what it can do', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null })
    render(<ConsentScreen session={null} />)
    expect(await screen.findByRole('heading', { name: 'Connect Claude' })).toBeInTheDocument()
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('auth-1')
    expect(screen.getByTestId('consent-host')).toHaveTextContent('claude.ai')
    expect(screen.getByText('See your albums, tags and rotation')).toBeInTheDocument()
    expect(screen.getByText('me@example.com')).toBeInTheDocument()
  })

  it('Allow approves and sends the browser back to the app', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null })
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=x' }, error: null })
    render(<ConsentScreen session={null} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?code=x'))
    expect(oauth.approveAuthorization).toHaveBeenCalledWith('auth-1', { skipBrowserRedirect: true })
    expect(screen.getByRole('heading', { name: 'Claude connected' })).toBeInTheDocument()
  })

  it('Cancel denies', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null })
    oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?error=access_denied' }, error: null })
    render(<ConsentScreen session={null} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/cb?error=access_denied'))
    expect(screen.getByRole('heading', { name: 'Not connected' })).toBeInTheDocument()
  })

  it('goes straight back when the app was allowed before', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?code=y' }, error: null })
    render(<ConsentScreen session={null} />)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/cb?code=y'))
  })

  it('an unknown or expired request says so', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: 'not found' } })
    render(<ConsentScreen session={null} />)
    expect(await screen.findByRole('heading', { name: 'Link expired' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Bummer' })).toHaveAttribute('href', '/')
  })

  it('switch account signs out and stays here', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null })
    const onSwitch = vi.fn()
    render(<ConsentScreen session={null} onSwitchAccount={onSwitch} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Switch account' }))
    expect(onSwitch).toHaveBeenCalled()
  })
})
