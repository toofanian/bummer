import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

vi.stubGlobal('localStorage', (() => {
  let store = {}
  return {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => { store[k] = String(v) },
    removeItem: (k) => { delete store[k] },
    clear: () => { store = {} },
  }
})())

const mockInitiateLogin = vi.fn()
const mockHandleCallback = vi.fn()
const mockFinishProxyLogin = vi.fn()
vi.mock('../hooks/useSpotifyAuth', () => ({
  useSpotifyAuth: () => ({
    initiateLogin: mockInitiateLogin,
    handleCallback: mockHandleCallback,
    finishProxyLogin: mockFinishProxyLogin,
    accessToken: null,
    logout: vi.fn(),
  }),
}))

vi.stubGlobal('fetch', vi.fn())

// Demo mode (#399): off unless a test turns it on.
const demo = vi.hoisted(() => ({ active: false }))
vi.mock('../demo/install', async (orig) => ({ ...(await orig()), demoActive: () => demo.active }))

import OnboardingWizard from './OnboardingWizard'

const fakeSession = { access_token: 'supabase-jwt' }
const ID = '0123456789abcdef0123456789abcdef'
const REDIRECT_URI = import.meta.env.VITE_SPOTIFY_REDIRECT_URI ?? 'http://localhost:5173/auth/spotify/callback'

// Fake backend: route by "METHOD path". Each handler returns [status, body].
let routes
function json(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}
function installFetch() {
  fetch.mockImplementation((url, init = {}) => {
    const method = init.method ?? 'GET'
    const path = new URL(url, 'http://x').pathname
    const handler = routes[`${method} ${path}`]
    if (!handler) return json(200, {})
    const [status, body] = handler(init.body ? JSON.parse(init.body) : null)
    return json(status, body)
  })
}
function calls(method, path) {
  return fetch.mock.calls.filter(([url, init = {}]) =>
    (init.method ?? 'GET') === method && new URL(url, 'http://x').pathname === path)
}

function renderWizard(props = {}) {
  return render(<OnboardingWizard session={fakeSession} onComplete={vi.fn()} {...props} />)
}

function next(name) {
  fireEvent.click(screen.getByRole('button', { name }))
}

async function goToStep(step) {
  localStorage.setItem('bummer_onboarding', JSON.stringify({ step, clientId: null, updatedAt: Date.now() }))
  renderWizard()
  await screen.findByTestId(`step-${step}`)
}

describe('OnboardingWizard', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    window.history.replaceState({}, '', '/')
    routes = {
      'GET /auth/spotify-status': () => [200, { has_credentials: false, client_id: null }],
      'GET /onboarding/progress': () => [200, { step: null, client_id: null, updated_at: null }],
      'PUT /onboarding/progress': () => [200, { saved: true }],
      'DELETE /onboarding/progress': () => [200, { status: 'ok' }],
    }
    installFetch()
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('has a Cancel back to the app when opened from it (#397)', () => {
    const onCancel = vi.fn()
    renderWizard({ onCancel })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('has no Cancel without onCancel', () => {
    renderWizard()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
  })

  describe('services (#433)', () => {
    it('goes straight to the Spotify setup: no service list with a dead option', async () => {
      renderWizard()
      expect(await screen.findByTestId('step-why')).toBeInTheDocument()
      expect(screen.queryByText(/apple music/i)).toBeNull()
      expect(screen.queryByText(/choose your music service/i)).toBeNull()
    })

    it('does the same for someone who once picked Apple Music', async () => {
      localStorage.setItem('music_service_type', 'apple_music')
      renderWizard()
      expect(await screen.findByTestId('step-why')).toBeInTheDocument()
    })
  })

  describe('intro', () => {
    it('says in two short lines what it takes and what Bummer gets', async () => {
      renderWizard()
      const step = await screen.findByTestId('step-why')
      expect(step.querySelectorAll('p')).toHaveLength(2)
      expect(step).toHaveTextContent(/premium/i)
      expect(step).toHaveTextContent(/never your password/i)
      expect(step).not.toHaveTextContent(/rule, not ours/i)
    })

    it('has a sentence-case title, not all caps', async () => {
      renderWizard()
      await screen.findByTestId('step-why')
      expect(screen.getByRole('heading', { name: 'Connect Spotify' }).className).not.toMatch(/uppercase/)
    })

    it('offers a hand-off to a computer on a phone', async () => {
      const share = vi.fn().mockResolvedValue()
      const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
      navigator.share = share
      try {
        renderWizard()
        await screen.findByTestId('step-why')
        expect(screen.getByText(/easier on a computer/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /send.*link/i }))
        await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: window.location.origin })))
      } finally {
        ua.mockRestore()
        delete navigator.share
      }
    })

    it('does not show the phone hand-off on a computer', async () => {
      renderWizard()
      await screen.findByTestId('step-why')
      expect(screen.queryByText(/easier on a computer/i)).not.toBeInTheDocument()
    })

    it('counts only the real steps once past the intro', async () => {
      renderWizard()
      await screen.findByTestId('step-why')
      next(/let's go/i)
      expect(await screen.findByTestId('step-login')).toBeInTheDocument()
      expect(screen.getByText(/step 1 of 4/i)).toBeInTheDocument()
    })
  })

  describe('guided dashboard steps', () => {
    it('links straight to the developer dashboard and says which account to use', async () => {
      await goToStep('login')
      const link = screen.getByRole('link', { name: /open spotify developer dashboard/i })
      expect(link).toHaveAttribute('href', 'https://developer.spotify.com/dashboard')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
      expect(screen.getByText(/account you listen on/i)).toBeInTheDocument()
    })

    it('keeps the login help in one quiet "Need help?" fold', async () => {
      await goToStep('login')
      expect(screen.getAllByText(/need help\?/i)).toHaveLength(1)
      expect(screen.queryByText(/stuck\?/i)).toBeNull()
      const help = screen.getByText(/need help\?/i).closest('details')
      expect(help).not.toHaveAttribute('open')
      fireEvent.click(screen.getByText(/need help\?/i))
      const text = help.textContent
      expect(text).toMatch(/settings and privacy/i)
      expect(text).toMatch(/google, apple, facebook/i)
      expect(text).toMatch(/inbox/i)
      expect(text).toMatch(/verification email/i)
      expect(text).toMatch(/premium/i)
    })

    it('puts the whole create-app form on one screen, each field with a copy button', async () => {
      const writeText = vi.fn().mockResolvedValue()
      Object.assign(navigator, { clipboard: { writeText } })
      await goToStep('create')
      expect(screen.getByRole('link', { name: /open the create app form/i }))
        .toHaveAttribute('href', 'https://developer.spotify.com/dashboard/create')
      expect(screen.getAllByRole('button', { name: /^copy/i }).map(b => b.getAttribute('aria-label')))
        .toEqual(['Copy app name', 'Copy app description', 'Copy redirect URI'])
      expect(screen.getByText(REDIRECT_URI)).toBeInTheDocument()
      expect(screen.getByTestId('step-create')).toHaveTextContent(/web api/i)
      fireEvent.click(screen.getByRole('button', { name: /copy redirect uri/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(REDIRECT_URI))
      expect(await screen.findByRole('button', { name: /copy redirect uri/i })).toHaveTextContent(/copied/i)
    })

    it('tells the user to select the text by hand when copying fails', async () => {
      Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } })
      await goToStep('create')
      fireEvent.click(screen.getByRole('button', { name: /copy redirect uri/i }))
      expect(await screen.findByText(/select it and copy/i)).toBeInTheDocument()
    })

    it('walks forward and back through the steps', async () => {
      await goToStep('login')
      next(/i'm signed in/i)
      await screen.findByTestId('step-create')
      next(/it's saved/i)
      await screen.findByTestId('step-client_id')
      next(/^back$/i)
      await screen.findByTestId('step-create')
    })
  })

  describe('layout (#395, #433)', () => {
    it('puts the step buttons right under the content, outside the scrolling middle', async () => {
      await goToStep('login')
      const footer = screen.getByTestId('wizard-footer')
      const middle = screen.getByTestId('wizard-scroll')
      expect(footer).toContainElement(screen.getByRole('button', { name: /i'm signed in/i }))
      expect(footer).toContainElement(screen.getByRole('button', { name: /^back$/i }))
      expect(middle).not.toContainElement(screen.getByRole('button', { name: /i'm signed in/i }))
      // Not pinned to the bottom of the screen: the middle doesn't stretch.
      expect(middle.className).not.toMatch(/flex-1/)
      expect(middle.nextElementSibling).toBe(footer)
      expect(screen.getByTestId('wizard-header')).toHaveTextContent(/step 1 of 4/i)
    })

    it('submits the Client ID from the footer button', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'ok' }]
      await goToStep('client_id')
      fireEvent.change(screen.getByLabelText(/client id/i), { target: { value: ID } })
      const submit = screen.getByRole('button', { name: /check with spotify/i })
      expect(screen.getByTestId('wizard-footer')).toContainElement(submit)
      fireEvent.click(submit)
      expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
    })
  })

  describe('saved progress', () => {
    it('saves each step locally and to the server', async () => {
      await goToStep('login')
      next(/i'm signed in/i)
      await screen.findByTestId('step-create')
      expect(JSON.parse(localStorage.getItem('bummer_onboarding')).step).toBe('create')
      await waitFor(() => expect(calls('PUT', '/onboarding/progress').length).toBeGreaterThan(0))
      const put = calls('PUT', '/onboarding/progress').at(-1)
      expect(JSON.parse(put[1].body)).toEqual({ step: 'create', client_id: null })
      expect(put[1].headers.Authorization).toBe('Bearer supabase-jwt')
    })

    it('resumes where the user left off', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'create', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      expect(await screen.findByTestId('step-create')).toBeInTheDocument()
      expect(screen.getByText(/picking up where you left off/i)).toBeInTheDocument()
    })

    it('resumes a setup saved under the old three form steps on the one form screen', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'redirect', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      expect(await screen.findByTestId('step-create')).toBeInTheDocument()
    })

    it('resumes from the server when another device got further', async () => {
      routes['GET /onboarding/progress'] = () => [200, { step: 'client_id', client_id: ID, updated_at: new Date(Date.now() + 1000).toISOString() }]
      renderWizard()
      expect(await screen.findByTestId('step-client_id')).toBeInTheDocument()
      expect(screen.getByLabelText(/client id/i)).toHaveValue(ID)
    })

    it('can start over', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'create', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      await screen.findByTestId('step-create')
      fireEvent.click(screen.getByRole('button', { name: /start over/i }))
      expect(await screen.findByTestId('step-why')).toBeInTheDocument()
    })
  })

  describe('Client ID step', () => {
    function typeId(value) {
      const input = screen.getByLabelText(/client id/i)
      fireEvent.change(input, { target: { value } })
      fireEvent.blur(input)
    }

    describe('in the demo (#399)', () => {
      const built = globalThis.__DEMO_MODE__
      beforeEach(() => { globalThis.__DEMO_MODE__ = true; demo.active = true })
      afterEach(() => { globalThis.__DEMO_MODE__ = built; demo.active = false })

      it('comes filled in, so a visitor without a Spotify app can go on', async () => {
        routes['POST /onboarding/check-client-id'] = (body) => [200, { status: /^[0-9a-f]{32}$/.test(body.client_id) ? 'ok' : 'invalid_client' }]
        await goToStep('client_id')
        expect(screen.getByLabelText(/client id/i).value).toMatch(/^[0-9a-f]{32}$/)
        next(/check with spotify/i)
        expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
      })
    })

    it('starts empty outside the demo', async () => {
      await goToStep('client_id')
      expect(screen.getByLabelText(/client id/i).value).toBe('')
    })

    it('warns not to paste the Client secret', async () => {
      await goToStep('client_id')
      expect(screen.getByText(/not the client secret/i)).toBeInTheDocument()
    })

    it('shows a specific error for a short paste and does not call the server', async () => {
      await goToStep('client_id')
      typeId(ID.slice(0, 20))
      expect(screen.getByRole('alert')).toHaveTextContent(/32 characters; this is 20/)
      next(/check with spotify/i)
      expect(calls('POST', '/onboarding/check-client-id')).toHaveLength(0)
    })

    it('accepts a pasted dashboard URL', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'ok' }]
      await goToStep('client_id')
      typeId(`https://developer.spotify.com/dashboard/${ID}`)
      next(/check with spotify/i)
      await screen.findByTestId('step-connect')
      expect(JSON.parse(calls('POST', '/onboarding/check-client-id')[0][1].body))
        .toEqual({ client_id: ID, redirect_uri: REDIRECT_URI })
    })

    it('explains an unknown Client ID', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'invalid_client' }]
      await goToStep('client_id')
      typeId(ID)
      next(/check with spotify/i)
      expect(await screen.findByText(/spotify doesn't recognize this client id/i)).toBeInTheDocument()
      expect(screen.getByTestId('step-client_id')).toBeInTheDocument()
    })

    it('explains a missing redirect URI and shows it again', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'redirect_mismatch' }]
      await goToStep('client_id')
      typeId(ID)
      next(/check with spotify/i)
      expect(await screen.findByText(/redirect uri isn't on it yet/i)).toBeInTheDocument()
      expect(screen.getByText(REDIRECT_URI)).toBeInTheDocument()
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'ok' }]
      next(/check again/i)
      expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
    })

    it('lets the user continue when Spotify could not be checked', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'unverified' }]
      await goToStep('client_id')
      typeId(ID)
      next(/check with spotify/i)
      fireEvent.click(await screen.findByRole('button', { name: /continue anyway/i }))
      expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
    })

    it('treats a failed check request like an unverified one', async () => {
      routes['POST /onboarding/check-client-id'] = () => [500, { detail: 'boom' }]
      await goToStep('client_id')
      typeId(ID)
      next(/check with spotify/i)
      expect(await screen.findByRole('button', { name: /continue anyway/i })).toBeInTheDocument()
    })

    it('saves the checked Client ID with the progress', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'ok' }]
      await goToStep('client_id')
      typeId(ID)
      next(/check with spotify/i)
      await screen.findByTestId('step-connect')
      await waitFor(() => {
        const put = calls('PUT', '/onboarding/progress').at(-1)
        expect(JSON.parse(put[1].body)).toEqual({ step: 'connect', client_id: ID })
      })
    })
  })

  describe('connect step', () => {
    it('starts the Spotify sign-in, without repeating the permission list Spotify shows', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: ID, updatedAt: Date.now() }))
      renderWizard()
      const step = await screen.findByTestId('step-connect')
      expect(step.querySelectorAll('li')).toHaveLength(0)
      next(/connect spotify/i)
      await waitFor(() => expect(mockInitiateLogin).toHaveBeenCalledWith('supabase-jwt', { clientId: ID }))
      expect(localStorage.getItem('music_service_type')).toBe('spotify')
    })

    it('without a Client ID goes back to the Client ID step', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      expect(await screen.findByTestId('step-client_id')).toBeInTheDocument()
    })
  })

  describe('returning from Spotify (no Test screen, #433)', () => {
    beforeEach(() => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: ID, updatedAt: Date.now() }))
    })

    function returnFromSpotify(testResult) {
      mockHandleCallback.mockResolvedValue({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600, client_id: ID })
      routes['POST /auth/spotify-token'] = () => [200, { status: 'ok' }]
      routes['GET /onboarding/test-connection'] = testResult
      window.history.replaceState({}, '', `/auth/spotify/callback?code=abc&state=st`)
      const onComplete = vi.fn()
      renderWizard({ onComplete })
      return onComplete
    }

    it('stores the tokens, clears saved progress and opens the library when the connection works', async () => {
      const onComplete = returnFromSpotify(() => [200, { ok: true, display_name: 'Alex', saved_albums: 1234 }])
      await waitFor(() => expect(onComplete).toHaveBeenCalled())
      expect(mockHandleCallback).toHaveBeenCalledWith('abc', 'st')
      expect(window.location.search).toBe('')
      const body = JSON.parse(calls('POST', '/auth/spotify-token')[0][1].body)
      expect(body).toEqual({ client_id: ID, access_token: 'acc', refresh_token: 'ref', expires_in: 3600 })
      expect(calls('DELETE', '/onboarding/progress')).toHaveLength(1)
      expect(localStorage.getItem('bummer_onboarding')).toBeNull()
      expect(screen.queryByText(/test the connection/i)).toBeNull()
    })

    it('opens the library too when Spotify could not be reached for the check', async () => {
      const onComplete = returnFromSpotify(() => [200, { ok: false, code: 'spotify_error' }])
      await waitFor(() => expect(onComplete).toHaveBeenCalled())
    })

    it('a wrong account shows one line and one Reconnect button', async () => {
      const onComplete = returnFromSpotify(() => [200, { ok: false, code: 'account_not_allowed' }])
      const step = await screen.findByTestId('step-wrong-account')
      expect(step.querySelectorAll('p')).toHaveLength(1)
      expect(step).toHaveTextContent(/account that made the app/i)
      expect(screen.getByTestId('wizard-footer')).toContainElement(screen.getByRole('button', { name: 'Reconnect' }))
      expect(onComplete).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
      await waitFor(() => expect(mockInitiateLogin).toHaveBeenCalledWith('supabase-jwt', { clientId: ID }))
    })

    it('shows why a cancelled sign-in matters, back on the connect step', async () => {
      window.history.replaceState({}, '', '/auth/spotify/callback?error=access_denied&state=st')
      renderWizard()
      expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(/you cancelled/i)
      expect(mockHandleCallback).not.toHaveBeenCalled()
    })

    it('handles the preview proxy error parameter too', async () => {
      window.history.replaceState({}, '', '/?spotify_error=access_denied')
      renderWizard()
      expect(await screen.findByTestId('step-connect')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(/you cancelled/i)
    })

    it('explains a state mismatch', async () => {
      mockHandleCallback.mockRejectedValue(Object.assign(new Error('x'), { code: 'state_mismatch' }))
      window.history.replaceState({}, '', '/auth/spotify/callback?code=abc&state=bad')
      renderWizard()
      expect(await screen.findByText(/didn't start from this page/i)).toBeInTheDocument()
    })

    it('shows the server error when storing tokens fails', async () => {
      mockHandleCallback.mockResolvedValue({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600, client_id: ID })
      routes['POST /auth/spotify-token'] = () => [500, { detail: 'Server error' }]
      window.history.replaceState({}, '', '/auth/spotify/callback?code=abc&state=st')
      const onComplete = vi.fn()
      renderWizard({ onComplete })
      expect(await screen.findByText(/server error/i)).toBeInTheDocument()
      expect(onComplete).not.toHaveBeenCalled()
    })

    it('after a preview proxy sign-in checks the connection and opens the library', async () => {
      routes['GET /onboarding/test-connection'] = () => [200, { ok: true, display_name: 'Alex', saved_albums: 3 }]
      window.history.replaceState({}, '', '/auth/spotify/callback?proxy_success=true')
      const onComplete = vi.fn()
      renderWizard({ onComplete })
      await waitFor(() => expect(onComplete).toHaveBeenCalled())
      expect(mockFinishProxyLogin).toHaveBeenCalled()
      expect(calls('POST', '/auth/spotify-token')).toHaveLength(0)
    })
  })

  describe('expired connection (reauth)', () => {
    it('offers a one-tap reconnect with the saved Client ID', async () => {
      routes['GET /auth/spotify-status'] = () => [200, { has_credentials: false, client_id: ID }]
      renderWizard({ reauth: true })
      const button = await screen.findByRole('button', { name: /^reconnect spotify$/i })
      expect(screen.getByText(/spotify connection expired/i)).toBeInTheDocument()
      fireEvent.click(button)
      await waitFor(() => expect(mockInitiateLogin).toHaveBeenCalledWith('supabase-jwt', { clientId: ID }))
    })

    it('can switch to setting up a different app', async () => {
      localStorage.setItem('spotify_client_id', ID)
      renderWizard({ reauth: true })
      fireEvent.click(await screen.findByRole('button', { name: /different spotify app/i }))
      expect(await screen.findByTestId('step-client_id')).toBeInTheDocument()
    })
  })

  it('never writes the Client ID or tokens to the console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map(m => vi.spyOn(console, m).mockImplementation(() => {}))
    mockHandleCallback.mockResolvedValue({ access_token: 'acc-secret', refresh_token: 'ref-secret', expires_in: 3600, client_id: ID })
    routes['POST /auth/spotify-token'] = () => [500, { detail: 'nope' }]
    localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: ID, updatedAt: Date.now() }))
    window.history.replaceState({}, '', '/auth/spotify/callback?code=abc&state=st')
    renderWizard()
    await screen.findByText(/nope/i)
    await act(async () => {})
    const logged = spies.flatMap(s => s.mock.calls).flat().map(String).join(' ')
    expect(logged).not.toContain(ID)
    expect(logged).not.toContain('secret')
    spies.forEach(s => s.mockRestore())
  })
})
