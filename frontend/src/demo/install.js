// Wires demo mode into the app: a fake signed-in Supabase client, a fetch
// wrapper that answers backend calls from the in-browser fake backend, and a
// small "Demo" badge. Only reached when __DEMO_MODE__ is true (see gate.js);
// in every other build these imports are dead code and dropped.

import { resolveDemoActive } from './gate'
import { createDemoBackend } from './backend'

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
// Set by ?demo=onboarding (or the badge's Onboarding link): show the Spotify
// setup wizard instead of skipping it. Lasts for the tab.
const ONBOARDING_KEY = 'bummer_demo_onboarding'
const SPOTIFY_KEYS = [
  'spotify_client_id', 'spotify_access_token', 'spotify_expires_at', 'spotify_expires_in',
  'spotify_pending_client_id', 'spotify_oauth_state', 'spotify_pkce_verifier',
  'bummer_onboarding', 'music_service_type',
]

export function demoActive() {
  if (typeof window === 'undefined') return false
  let storage = null
  try { storage = window.sessionStorage } catch { /* blocked */ }
  return resolveDemoActive({
    built: true,
    hostname: window.location.hostname,
    search: window.location.search,
    storage,
  })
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

const defaultReload = () => window.location.reload()

export function createDemoSupabase({ backend, reload = defaultReload }) {
  const result = data => Promise.resolve({ data, error: null })
  const tables = {
    collection_tags: () => backend.collectionTags().map(r => ({ ...r })),
  }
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
    from: table => ({
      select: () => result(tables[table] ? tables[table]() : []),
    }),
  }
}

export function getDemoSupabase() {
  return createDemoSupabase({ backend: getBackend() })
}

function jsonResponse({ status, body }) {
  if (status === 204 || body === null) return new Response(null, { status })
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function createDemoFetch({ backend, apiBase, realFetch, delayMs = 120 }) {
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
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) {
      return realFetch(input, init)
    }
    const path = '/' + url.pathname.slice(base.pathname.length)
    const method = init.method || (isRequest ? input.method : 'GET')
    let rawBody = init.body
    if (rawBody === undefined && isRequest && !['GET', 'HEAD'].includes(method)) rawBody = await input.text()
    let body = null
    if (typeof rawBody === 'string' && rawBody) {
      try { body = JSON.parse(rawBody) } catch { body = null }
    }
    if (delayMs) await new Promise(r => setTimeout(r, delayMs))
    return jsonResponse(backend.handle(method, path + url.search, body))
  }
}

function addBadge(backend) {
  const wrap = document.createElement('div')
  wrap.setAttribute('data-demo-badge', '')
  wrap.style.cssText =
    // A slim tab hanging from the top edge, clear of the header's nav text.
    'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;' +
    'font:600 10px/1 system-ui,sans-serif;display:flex;gap:6px;align-items:center;' +
    'background:rgba(245,158,11,0.95);color:#111;border-radius:0 0 6px 6px;padding:2px 8px 3px;' +
    'box-shadow:0 1px 4px rgba(0,0,0,0.3);'
  const label = document.createElement('span')
  label.textContent = 'DEMO DATA'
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
    link('Real login', 'Use the real Google and Spotify login on this preview', () => {
      window.location.search = '?demo=off'
    }),
  )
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
    onboarding = window.sessionStorage.getItem(ONBOARDING_KEY) === '1'
  } catch { /* storage blocked: no onboarding demo */ }
  // Otherwise skip the Spotify connect step: the app treats a stored client
  // id and a fresh access token as "already connected".
  if (!onboarding) {
    try {
      window.localStorage.setItem('spotify_client_id', 'demo-client-id')
      window.localStorage.setItem('spotify_access_token', 'demo-spotify-access-token')
      window.localStorage.setItem('spotify_expires_at', String(Date.now() + 365 * 86400000))
    } catch { /* storage blocked: onboarding check still passes via /auth/spotify-status */ }
  }
  const apiBase = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
  window.fetch = createDemoFetch({ backend, apiBase, realFetch: window.fetch.bind(window) })
  addBadge(backend)
  console.info('[demo] Demo mode is on: fake account, seeded data, no real login. Add ?demo=off to use the real login.')
}
