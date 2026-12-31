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

  describe('service selector', () => {
    it('asks which music service first', () => {
      renderWizard()
      expect(screen.getByText(/choose your music service/i)).toBeInTheDocument()
      expect(screen.getByText('Spotify')).toBeInTheDocument()
      expect(screen.getByText('Apple Music')).toBeInTheDocument()
    })

    it('opens the Spotify intro after picking Spotify', async () => {
      renderWizard()
      fireEvent.click(screen.getByText('Spotify'))
      expect(await screen.findByTestId('step-why')).toBeInTheDocument()
    })

    it('shows Apple Music as coming soon, with a way back', () => {
      localStorage.setItem('music_service_type', 'apple_music')
      renderWizard()
      expect(screen.getByText(/coming soon/i)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /back/i }))
      expect(screen.getByText(/choose your music service/i)).toBeInTheDocument()
    })
  })

  describe('intro', () => {
    beforeEach(() => localStorage.setItem('music_service_type', 'spotify'))

    it('explains why a developer app is needed and what it takes', async () => {
      renderWizard()
      await screen.findByTestId('step-why')
      expect(screen.getByText(/five/i)).toBeInTheDocument()
      expect(screen.getAllByText(/premium/i).length).toBeGreaterThan(0)
      expect(screen.getByText(/never your spotify password/i)).toBeInTheDocument()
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

    it('shows the step counter once past the intro', async () => {
      renderWizard()
      await screen.findByTestId('step-why')
      next(/let's go/i)
      expect(await screen.findByTestId('step-login')).toBeInTheDocument()
      expect(screen.getByText(/step 1 of 7/i)).toBeInTheDocument()
    })
  })

  describe('guided dashboard steps', () => {
    it('links straight to the developer dashboard and says which account to use', async () => {
      await goToStep('login')
      const link = screen.getByRole('link', { name: /open spotify developer dashboard/i })
      expect(link).toHaveAttribute('href', 'https://developer.spotify.com/dashboard')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
      expect(screen.getByText(/same spotify account you listen/i)).toBeInTheDocument()
    })

    it('coaches people who do not know their Spotify login', async () => {
      await goToStep('login')
      const help = screen.getByText(/don't know your spotify login\?/i).closest('details')
      expect(help).not.toHaveAttribute('open')
      fireEvent.click(screen.getByText(/don't know your spotify login\?/i))
      expect(help).toHaveAttribute('open')
      const text = help.textContent
      expect(text).toMatch(/settings and privacy/i)
      expect(text).toMatch(/code/i)
      expect(text).toMatch(/google, apple, facebook/i)
      expect(text).toMatch(/phone number/i)
      expect(text).toMatch(/inbox/i)
    })

    it('needs one paste for both required fields, name and description', async () => {
      const writeText = vi.fn().mockResolvedValue()
      Object.assign(navigator, { clipboard: { writeText } })
      await goToStep('details')
      expect(screen.getByRole('link', { name: /open the create app form/i }))
        .toHaveAttribute('href', 'https://developer.spotify.com/dashboard/create')
      expect(screen.getAllByRole('button', { name: /^copy/i })).toHaveLength(1)
      expect(screen.getByText(/paste it into both/i)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /copy app name/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('Bummer'))
    })

    it('shows the exact redirect URI with a copy button and "Copied" feedback', async () => {
      const writeText = vi.fn().mockResolvedValue()
      Object.assign(navigator, { clipboard: { writeText } })
      await goToStep('redirect')
      expect(screen.getByText(REDIRECT_URI)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /copy redirect uri/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(REDIRECT_URI))
      expect(await screen.findByRole('button', { name: /copy redirect uri/i })).toHaveTextContent(/copied/i)
    })

    it('tells the user to select the text by hand when copying fails', async () => {
      Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } })
      await goToStep('redirect')
      fireEvent.click(screen.getByRole('button', { name: /copy redirect uri/i }))
      expect(await screen.findByText(/select it and copy/i)).toBeInTheDocument()
    })

    it('has troubleshooting help on each step', async () => {
      await goToStep('save')
      expect(screen.getByText(/stuck\?/i)).toBeInTheDocument()
    })

    it('walks forward and back through the steps', async () => {
      await goToStep('login')
      next(/i'm signed in/i)
      await screen.findByTestId('step-details')
      next(/^back$/i)
      await screen.findByTestId('step-login')
    })
  })

  describe('layout (#395)', () => {
    it('keeps the step buttons in a fixed footer outside the scrolling middle', async () => {
      await goToStep('login')
      const footer = screen.getByTestId('wizard-footer')
      const middle = screen.getByTestId('wizard-scroll')
      expect(footer).toContainElement(screen.getByRole('button', { name: /i'm signed in/i }))
      expect(footer).toContainElement(screen.getByRole('button', { name: /^back$/i }))
      expect(middle).not.toContainElement(screen.getByRole('button', { name: /i'm signed in/i }))
      expect(middle).toContainElement(screen.getByText(/sign in to spotify for developers/i))
      expect(screen.getByTestId('wizard-header')).toHaveTextContent(/step 1 of 7/i)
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

    it('lists the listening history permission on the approve step (#419)', async () => {
      routes['POST /onboarding/check-client-id'] = () => [200, { status: 'ok' }]
      await goToStep('client_id')
      fireEvent.change(screen.getByLabelText(/client id/i), { target: { value: ID } })
      fireEvent.click(screen.getByRole('button', { name: /check with spotify/i }))
      const step = await screen.findByTestId('step-connect')
      expect(step).toHaveTextContent("See what you've listened to recently")
    })
  })

  describe('saved progress', () => {
    beforeEach(() => localStorage.setItem('music_service_type', 'spotify'))

    it('saves each step locally and to the server', async () => {
      await goToStep('details')
      next(/next: redirect uri/i)
      await screen.findByTestId('step-redirect')
      expect(JSON.parse(localStorage.getItem('bummer_onboarding')).step).toBe('redirect')
      await waitFor(() => expect(calls('PUT', '/onboarding/progress').length).toBeGreaterThan(0))
      const put = calls('PUT', '/onboarding/progress').at(-1)
      expect(JSON.parse(put[1].body)).toEqual({ step: 'redirect', client_id: null })
      expect(put[1].headers.Authorization).toBe('Bearer supabase-jwt')
    })

    it('resumes where the user left off, skipping the service picker', async () => {
      localStorage.removeItem('music_service_type')
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'save', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      expect(await screen.findByTestId('step-save')).toBeInTheDocument()
      expect(screen.getByText(/picking up where you left off/i)).toBeInTheDocument()
    })

    it('resumes from the server when another device got further', async () => {
      routes['GET /onboarding/progress'] = () => [200, { step: 'client_id', client_id: ID, updated_at: new Date(Date.now() + 1000).toISOString() }]
      renderWizard()
      expect(await screen.findByTestId('step-client_id')).toBeInTheDocument()
      expect(screen.getByLabelText(/client id/i)).toHaveValue(ID)
    })

    it('can start over', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'save', clientId: null, updatedAt: Date.now() }))
      renderWizard()
      await screen.findByTestId('step-save')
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
    it('lists the permissions in plain words and starts the Spotify sign-in', async () => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: ID, updatedAt: Date.now() }))
      renderWizard()
      await screen.findByTestId('step-connect')
      expect(screen.getByText(/see your saved albums/i)).toBeInTheDocument()
      expect(screen.getByText(/control playback/i)).toBeInTheDocument()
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

  describe('returning from Spotify', () => {
    beforeEach(() => {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'connect', clientId: ID, updatedAt: Date.now() }))
    })

    it('stores the tokens, clears saved progress and tests the connection', async () => {
      mockHandleCallback.mockResolvedValue({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600, client_id: ID })
      routes['POST /auth/spotify-token'] = () => [200, { status: 'ok' }]
      routes['GET /onboarding/test-connection'] = () => [200, { ok: true, display_name: 'Alex', saved_albums: 1234 }]
      window.history.replaceState({}, '', `/auth/spotify/callback?code=abc&state=st`)
      const onComplete = vi.fn()
      renderWizard({ onComplete })
      expect(await screen.findByText(/connected as alex/i)).toBeInTheDocument()
      expect(screen.getByText(/1,234 saved albums/i)).toBeInTheDocument()
      expect(mockHandleCallback).toHaveBeenCalledWith('abc', 'st')
      expect(window.location.search).toBe('')
      const body = JSON.parse(calls('POST', '/auth/spotify-token')[0][1].body)
      expect(body).toEqual({ client_id: ID, access_token: 'acc', refresh_token: 'ref', expires_in: 3600 })
      expect(calls('DELETE', '/onboarding/progress')).toHaveLength(1)
      expect(localStorage.getItem('bummer_onboarding')).toBeNull()
      expect(onComplete).not.toHaveBeenCalled()
      next(/open my library/i)
      expect(onComplete).toHaveBeenCalled()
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

    it('after a preview proxy sign-in goes straight to the connection test', async () => {
      routes['GET /onboarding/test-connection'] = () => [200, { ok: true, display_name: 'Alex', saved_albums: 3 }]
      window.history.replaceState({}, '', '/auth/spotify/callback?proxy_success=true')
      renderWizard()
      expect(await screen.findByText(/connected as alex/i)).toBeInTheDocument()
      expect(mockFinishProxyLogin).toHaveBeenCalled()
      expect(calls('POST', '/auth/spotify-token')).toHaveLength(0)
    })
  })

  describe('connection test', () => {
    async function renderTest(result) {
      routes['GET /onboarding/test-connection'] = result
      routes['POST /auth/spotify-token'] = () => [200, { status: 'ok' }]
      mockHandleCallback.mockResolvedValue({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600, client_id: ID })
      window.history.replaceState({}, '', '/auth/spotify/callback?code=abc&state=st')
      renderWizard()
      await screen.findByTestId('step-test')
    }

    it('explains a Spotify account that is not allowed to use the app', async () => {
      await renderTest(() => [200, { ok: false, code: 'account_not_allowed' }])
      expect(await screen.findByText(/different spotify account/i)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /sign out of spotify/i })).toBeInTheDocument()
      expect(screen.getByText(/don't know your spotify login\?/i)).toBeInTheDocument()
      expect(screen.getByTestId('wizard-footer')).toContainElement(screen.getByRole('button', { name: /reconnect/i }))
      fireEvent.click(screen.getByRole('button', { name: /reconnect/i }))
      await waitFor(() => expect(mockInitiateLogin).toHaveBeenCalledWith('supabase-jwt', { clientId: ID }))
    })

    it('offers a retry when Spotify could not be reached', async () => {
      let n = 0
      await renderTest(() => (++n === 1 ? [200, { ok: false, code: 'spotify_error' }] : [200, { ok: true, display_name: 'A', saved_albums: 1 }]))
      fireEvent.click(await screen.findByRole('button', { name: /try again/i }))
      expect(await screen.findByText(/connected as a/i)).toBeInTheDocument()
    })

    it('says so when the library is empty', async () => {
      await renderTest(() => [200, { ok: true, display_name: 'A', saved_albums: 0 }])
      expect(await screen.findByText(/no saved albums yet/i)).toBeInTheDocument()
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
