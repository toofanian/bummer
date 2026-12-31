// Wires demo mode into the app: a fake signed-in Supabase client, a fetch
// wrapper that answers backend calls from the in-browser fake backend, and a
// secret "Demo data" menu, opened by tapping Settings five times
// (secretMenu.js, DemoMenu.jsx; a floating badge only
// during the onboarding demo, where Settings can't be reached). Only reached when __DEMO_MODE__ is true (see gate.js);
// in every other build these imports are dead code and dropped.

import { demoBetaHostAllowed, resolveDemoActive } from './gate'
import { enterBetaDemo, exitBetaDemo, restoreRealAccount } from './betaDemo'
import { createCoverRasterizer } from './rasterCovers'
import { registerFullSize } from '../lib/albumArt'
import { createDemoBackend } from './backend'
import { markTourPending } from '../tour/tourState'
import { SIMULATIONS, SIMULATE_KEY, SLOW_DELAY_MS, resolveSimulation, simulatedFailure } from './simulate'

export const DEMO_SESSION = Object.freeze({
  access_token: 'demo-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800, // 2100-01-01: never expires
  refresh_token: 'demo-refresh-token',
  user: Object.freeze({
    id: '00000000-0000-4000-a000-00000000de30',
    email: 'demo.listener@demo.invalid',
    user_metadata: Object.freeze({ full_name: 'Demo Listener' }),
  }),
})

const ALBUMS_CACHE_KEY = 'bsi_albums_cache'
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token'
// The app polls playback straight from Spotify (#533): the demo answers it
// from the fake player, in Spotify's shape.
const SPOTIFY_PLAYER_URL = 'https://api.spotify.com/v1/me/player'

function spotifyPlayerResponse(state) {
  const track = state?.track
  if (!track) return new Response(null, { status: 204 })
  return jsonResponse({
    status: 200,
    body: {
      is_playing: state.is_playing,
      progress_ms: track.progress_ms,
      context: state.context_uri ? { uri: state.context_uri } : null,
      device: state.device,
      item: {
        id: track.service_id,
        ...(track.linked_from_service_id ? { linked_from: { id: track.linked_from_service_id } } : {}),
        name: track.name,
        duration_ms: track.duration_ms,
        artists: (track.artists ?? []).map(name => ({ name })),
        album: { id: track.album_service_id, name: track.album, images: track.image_url ? [{ url: track.image_url }] : [] },
      },
    },
  })
}
// Set by ?demo=onboarding (or the Onboarding button in Settings): show the Spotify
// setup wizard instead of skipping it. Lasts for the tab.
const ONBOARDING_KEY = 'bummer_demo_onboarding'
const SPOTIFY_KEYS = [
  'spotify_client_id', 'spotify_access_token', 'spotify_expires_at', 'spotify_expires_in',
  'spotify_pending_client_id', 'spotify_oauth_state', 'spotify_pkce_verifier',
  'bummer_onboarding', 'music_service_type',
]

// The demo's Client ID step comes filled in with this (#399): a visitor has no
// Spotify app to copy one from. Any 32-hex ID passes the demo backend's check.
export const DEMO_CLIENT_ID = '5ea7c0ffee5ea7c0ffee5ea7c0ffee5e'

export function demoActive() {
  if (typeof window === 'undefined') return false
  let storage = null
  try { storage = window.sessionStorage } catch { /* blocked */ }
  return resolveDemoActive({
    built: true,
    beta: __DEMO_BETA__,
    hostname: window.location.hostname,
    search: window.location.search,
    storage,
  })
}

// Beta (#418): the secret menu also works in the real account, to switch to
// the demo. Previews only have it in the demo.
export function demoMenuAvailable() {
  if (typeof window === 'undefined') return false
  if (__DEMO_BETA__) return demoBetaHostAllowed(window.location.hostname)
  return demoActive()
}

function browserStorages() {
  return { local: window.localStorage, session: window.sessionStorage }
}

// Beta: called before the app reads storage. If the tab was closed in the
// demo, put the real account back now.
export function restoreRealAccountOnBoot() {
  if (!__DEMO_BETA__ || demoActive()) return
  try { restoreRealAccount(browserStorages()) } catch { /* storage blocked */ }
}

let backendSingleton = null
function getBackend() {
  if (!backendSingleton) {
    let storage = null
    try { storage = window.localStorage } catch { /* blocked */ }
    backendSingleton = createDemoBackend({ storage })
  }
  return backendSingleton
}

function resetAndReload(backend, reload) {
  backend.reset()
  try { window.localStorage.removeItem(ALBUMS_CACHE_KEY) } catch { /* ignore */ }
  reload()
}

// Demo covers are served as bitmap URLs that only live as long as the page
// (rasterCovers.js), so caches of them from a previous visit would show broken
// images until the first response arrives. Start each visit without them.
export function forgetCachedCovers(storage) {
  for (const key of [ALBUMS_CACHE_KEY, 'bsi_home_cache', 'bsi_sync_fingerprint']) {
    try { storage?.removeItem(key) } catch { /* ignore */ }
  }
}

const defaultReload = () => window.location.reload()

export function createDemoSupabase({ backend, reload = defaultReload }) {
  const result = data => Promise.resolve({ data, error: null })
  return {
    auth: {
      getSession: () => result({ session: DEMO_SESSION }),
      getUser: () => result({ user: DEMO_SESSION.user }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithOAuth: () => result({}),
      // "Sign out" in the demo starts over with fresh seed data.
      signOut: async () => {
        resetAndReload(backend, reload)
        return { error: null }
      },
    },
  }
}

export function getDemoSupabase() {
  return createDemoSupabase({ backend: getBackend() })
}

function jsonResponse({ status, body }) {
  if (status === 204 || body === null) return new Response(null, { status })
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function createDemoFetch({ backend, apiBase, realFetch, delayMs = 120, simulate = () => 'none', covers = null }) {
  const origin = typeof window !== 'undefined' ? window.location.href : 'http://localhost/'
  const base = new URL(apiBase.replace(/\/+$/, '') + '/', origin)
  return async function demoFetch(input, init = {}) {
    const isRequest = typeof Request !== 'undefined' && input instanceof Request
    const url = new URL(isRequest ? input.url : String(input), origin)
    // The onboarding wizard's Spotify sign-in: the PKCE token exchange.
    if (url.href === SPOTIFY_TOKEN_URL) {
      const t = Date.now()
      return jsonResponse({ status: 200, body: { access_token: `demo-${t}`, refresh_token: `demo-refresh-${t}`, expires_in: 3600, token_type: 'Bearer' } })
    }
    const spotifyPlayer = url.href === SPOTIFY_PLAYER_URL && (init.method || 'GET') === 'GET'
    if (!spotifyPlayer && (url.origin !== base.origin || !url.pathname.startsWith(base.pathname))) {
      return realFetch(input, init)
    }
    const path = spotifyPlayer ? '/playback/state' : '/' + url.pathname.slice(base.pathname.length)
    const method = init.method || (isRequest ? input.method : 'GET')
    let rawBody = init.body
    if (rawBody === undefined && isRequest && !['GET', 'HEAD'].includes(method)) rawBody = await input.text()
    let body = null
    if (typeof rawBody === 'string' && rawBody) {
      try { body = JSON.parse(rawBody) } catch { body = null }
    }
    const mode = simulate()
    const wait = mode === 'slow' ? SLOW_DELAY_MS : delayMs
    if (wait) await new Promise(r => setTimeout(r, wait))
    const failure = simulatedFailure(mode, method, path)
    if (failure === 'network') throw new TypeError('Failed to fetch')
    if (failure) return jsonResponse(failure)
    const res = backend.handle(method, spotifyPlayer ? path : path + url.search, body)
    if (spotifyPlayer) {
      if (res.status !== 200) return jsonResponse(res)
      return spotifyPlayerResponse(covers && res.body ? await covers.process(res.body) : res.body)
    }
    // Bitmaps for the demo's SVG covers (#338, see rasterCovers.js).
    if (covers && res.body) return jsonResponse({ ...res, body: await covers.process(res.body) })
    return jsonResponse(res)
  }
}

function currentSimulation() {
  let storage = null
  try { storage = window.sessionStorage } catch { /* blocked */ }
  return resolveSimulation({ search: window.location.search, storage })
}

// Offline mode also makes the browser look offline, so the app's offline
// banner and reconnect logic run exactly as they would for real.
function fakeOffline() {
  try {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
    window.dispatchEvent(new Event('offline'))
  } catch { /* navigator locked down: requests still fail */ }
}

function setSimulation(value) {
  try {
    if (value === 'none') window.sessionStorage.removeItem(SIMULATE_KEY)
    else window.sessionStorage.setItem(SIMULATE_KEY, value)
  } catch { /* blocked */ }
  // Reload without ?simulate= so the stored choice wins.
  const url = new URL(window.location.href)
  url.searchParams.delete('simulate')
  window.location.replace(url.toString())
}

// What the secret "Demo data" menu runs (#281).
export function demoActions() {
  if (__DEMO_BETA__) {
    return {
      beta: true,
      active: demoActive(),
      enterDemo: () => {
        let ok = false
        try { ok = enterBetaDemo(browserStorages()) } catch { /* storage blocked */ }
        if (ok) window.location.assign('/')
        else console.warn('[demo] Could not put the real account aside; staying in it.')
      },
      exitDemo: () => {
        try { exitBetaDemo(browserStorages()) } catch { /* storage blocked */ }
        window.location.assign('/')
      },
      reset: () => resetAndReload(getBackend(), defaultReload),
      onboarding: () => window.location.assign('/?demo=onboarding'),
      newAccount: () => { window.location.search = '?demo=new' },
      simulation: currentSimulation(),
      setSimulation,
    }
  }
  return {
    reset: () => resetAndReload(getBackend(), defaultReload),
    onboarding: () => window.location.assign('/?demo=onboarding'),
    newAccount: () => { window.location.search = '?demo=new' },
    realLogin: () => { window.location.search = '?demo=off' },
    simulation: currentSimulation(),
    setSimulation,
  }
}

function simulateSelect(current) {
  const select = document.createElement('select')
  select.title = 'Preview an error, offline or slow state'
  select.setAttribute('aria-label', 'Simulate a failure')
  select.style.cssText = 'font:inherit;font-weight:500;background:transparent;color:inherit;border:1px solid rgba(0,0,0,0.35);border-radius:3px;padding:0 2px;cursor:pointer;'
  for (const s of SIMULATIONS) {
    const opt = document.createElement('option')
    opt.value = s.id
    opt.textContent = s.id === 'none' ? 'Simulate…' : s.label
    if (s.id === current) opt.selected = true
    select.append(opt)
  }
  select.addEventListener('change', () => setSimulation(select.value))
  return select
}

function addBadge(backend) {
  const wrap = document.createElement('div')
  wrap.setAttribute('data-demo-badge', '')
  wrap.style.cssText =
    // A slim tab hanging below the status bar (tappable in the iPhone
    // home-screen app, #266), clear of the header's nav text.
    'position:fixed;top:env(safe-area-inset-top, 0px);left:50%;transform:translateX(-50%);z-index:2147483647;' +
    'font:600 10px/1 system-ui,sans-serif;display:flex;gap:6px;align-items:center;' +
    'background:rgba(245,158,11,0.95);color:#111;border-radius:0 0 6px 6px;padding:2px 8px 3px;' +
    'box-shadow:0 1px 4px rgba(0,0,0,0.3);'
  // On a phone the full badge covers the header, so it starts as a small
  // "DEMO" tab that opens the controls when tapped.
  const narrow = window.matchMedia?.('(max-width: 600px)').matches ?? false
  const label = document.createElement(narrow ? 'button' : 'span')
  label.textContent = narrow ? 'DEMO ▾' : 'DEMO DATA'
  const mode = currentSimulation()
  const link = (text, title, onClick) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.title = title
    b.style.cssText = 'all:unset;cursor:pointer;text-decoration:underline;font-weight:500;'
    b.addEventListener('click', onClick)
    return b
  }
  wrap.append(
    label,
    link('Reset', 'Throw away changes and start over with fresh demo data', () => resetAndReload(backend, defaultReload)),
    link('Onboarding', 'Walk through the Spotify setup wizard a new user sees', () => {
      window.location.assign('/?demo=onboarding')
    }),
    __DEMO_BETA__
      ? link('Your account', 'Leave the demo', () => demoActions().exitDemo())
      : link('Real login', 'Use the real Google and Spotify login on this preview', () => {
        window.location.search = '?demo=off'
      }),
    simulateSelect(mode),
  )
  if (narrow) {
    label.type = 'button'
    label.setAttribute('aria-expanded', 'false')
    label.setAttribute('aria-label', 'Demo controls')
    label.style.cssText = 'all:unset;cursor:pointer;font-weight:700;'
    const controls = [...wrap.children].slice(1)
    const show = open => {
      controls.forEach(el => { el.style.display = open ? '' : 'none' })
      label.textContent = open ? 'DEMO ▴' : 'DEMO ▾'
      label.setAttribute('aria-expanded', String(open))
    }
    show(false)
    label.addEventListener('click', () => show(label.getAttribute('aria-expanded') !== 'true'))
  }
  document.body.appendChild(wrap)
}

export function activateDemo() {
  const backend = getBackend()
  let onboarding = false
  try {
    if (new URLSearchParams(window.location.search).get('demo') === 'onboarding') {
      // Start the wizard from scratch, then drop the parameter so a reload
      // resumes instead of restarting.
      window.sessionStorage.setItem(ONBOARDING_KEY, '1')
      backend.startOnboarding()
      SPOTIFY_KEYS.forEach(k => window.localStorage.removeItem(k))
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (new URLSearchParams(window.location.search).get('demo') === 'new') {
      // A brand-new account (#397): no albums, no streaming service.
      window.sessionStorage.removeItem(ONBOARDING_KEY)
      backend.startNew()
      SPOTIFY_KEYS.forEach(k => window.localStorage.removeItem(k))
      window.localStorage.removeItem(ALBUMS_CACHE_KEY)
      // A new account sees the tour, as a real one does.
      markTourPending()
      window.history.replaceState({}, '', window.location.pathname)
    }
    onboarding = window.sessionStorage.getItem(ONBOARDING_KEY) === '1'
  } catch { /* storage blocked: no onboarding demo */ }
  // Otherwise skip the Spotify connect step: the app treats a stored client
  // id and a fresh access token as "already connected". An account with no
  // service connected (#397) stays without one.
  if (!onboarding && backend.state.spotifyConnected !== false) {
    try {
      window.localStorage.setItem('spotify_client_id', 'demo-client-id')
      window.localStorage.setItem('spotify_access_token', 'demo-spotify-access-token')
      window.localStorage.setItem('spotify_expires_at', String(Date.now() + 365 * 86400000))
    } catch { /* storage blocked: onboarding check still passes via /auth/spotify-status */ }
  }
  try { forgetCachedCovers(window.localStorage) } catch { /* storage blocked */ }
  const apiBase = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
  const mode = currentSimulation()
  const covers = createCoverRasterizer({ onRaster: registerFullSize })
  // Start drawing the covers now, while the app's code loads.
  for (const path of ['/startup', '/home']) {
    try { covers.process(backend.handle('GET', path, null).body) } catch { /* drawn on first use */ }
  }
  window.fetch = createDemoFetch({ backend, apiBase, realFetch: window.fetch.bind(window), simulate: () => mode, covers })
  if (mode === 'offline') fakeOffline()
  // Settings holds the demo controls (#281); the onboarding wizard has no way
  // to Settings, so it keeps the floating badge.
  if (onboarding) addBadge(backend)
  if (mode !== 'none') console.info(`[demo] Simulating: ${mode}. Tap Settings five times, then pick "Simulate" to turn it off.`)
  console.info(__DEMO_BETA__
    ? '[demo] Demo account on beta: fake data, your real account is put aside. Tap Settings five times, then "Your account" to go back.'
    : '[demo] Demo mode is on: fake account, seeded data, no real login. Add ?demo=off to use the real login.')
}
