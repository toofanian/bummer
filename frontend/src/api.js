import { recordCall, recordResponse } from './lib/usage'

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

// Fired on window when the backend answers 401 { code: 'spotify_reauth_required' }:
// the stored Spotify token is missing or dead and the user has to reconnect.
export const SPOTIFY_REAUTH_EVENT = 'spotify-reauth-required'

// Fired on window when the backend answers 409 { code: 'no_service' } (#397):
// no streaming service is connected, a normal state. The app stops calling
// Spotify-backed routes; nothing is shown.
export const NO_SERVICE_EVENT = 'no-streaming-service'

async function signalIfReauthRequired(res) {
  if ((res?.status !== 401 && res?.status !== 409) || typeof res.clone !== 'function') return
  try {
    const body = await res.clone().json()
    if (res.status === 401 && body?.code === 'spotify_reauth_required') {
      window.dispatchEvent(new Event(SPOTIFY_REAUTH_EVENT))
    } else if (res.status === 409 && body?.code === 'no_service') {
      window.dispatchEvent(new Event(NO_SERVICE_EVENT))
    }
  } catch { /* non-JSON — not ours */ }
}

// Fired on window when the backend answers 503 with a Spotify rate-limit code
// (Spotify's per-developer quota is exhausted, or a burst limit). detail.until
// is the epoch ms before which callers should not hit Spotify-backed endpoints.
export const SPOTIFY_RATE_LIMITED_EVENT = 'spotify-rate-limited'

const RATE_LIMIT_CODES = new Set(['spotify_quota_exceeded', 'spotify_rate_limited'])
const DEFAULT_BACKOFF_S = 60
const MAX_BACKOFF_S = 600

let rateLimitedUntil = 0

export function spotifyRateLimitedUntil() {
  return rateLimitedUntil
}

export function isSpotifyRateLimited() {
  return Date.now() < rateLimitedUntil
}

// Test hook: module state outlives a single test.
export function resetSpotifyRateLimit() {
  rateLimitedUntil = 0
}

// A Spotify rate limit, from the backend's 503 or from Spotify itself (the
// browser polls playback directly, #533): back off every Spotify call.
export function noteSpotifyRateLimit(retryAfterSeconds, { background = false } = {}) {
  const seconds = Math.min(
    Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : DEFAULT_BACKOFF_S,
    MAX_BACKOFF_S,
  )
  rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + seconds * 1000)
  window.dispatchEvent(
    new CustomEvent(SPOTIFY_RATE_LIMITED_EVENT, { detail: { until: rateLimitedUntil, background } })
  )
}

async function signalIfRateLimited(res, background) {
  if (res?.status !== 503 || typeof res.clone !== 'function') return
  try {
    const body = await res.clone().json()
    if (!RATE_LIMIT_CODES.has(body?.code)) return
    noteSpotifyRateLimit(body.retry_after, { background })
  } catch { /* non-JSON 503 — not ours */ }
}

// Fired on window when the backend answers { code: 'spotify_unavailable' }:
// Spotify is down or timing out. The app shows a status banner for a while.
export const SPOTIFY_UNAVAILABLE_EVENT = 'spotify-unavailable'

async function signalIfSpotifyUnavailable(res, background) {
  if (res?.status !== 502 || typeof res.clone !== 'function') return
  try {
    const body = await res.clone().json()
    if (body?.code === 'spotify_unavailable') {
      window.dispatchEvent(new CustomEvent(SPOTIFY_UNAVAILABLE_EVENT, { detail: { background } }))
    }
  } catch { /* non-JSON 502 — not ours */ }
}

// A request that hangs (dead connection on a phone, a stuck function) would
// otherwise leave a spinner up forever. Long calls pass their own timeoutMs.
export const DEFAULT_TIMEOUT_MS = 30_000

function timeoutError() {
  const err = new Error('The request timed out')
  err.name = 'TimeoutError'
  return err
}

// The access token lives an hour. The session the app holds in state can be
// past that when a phone wakes the app up: Supabase refreshes it in the
// background, but the first requests (the playback poll, the library refresh
// on reconnect) would go out with the dead token and get 401 (#327). So a
// token that has expired, or is about to, is swapped for a fresh one first.
// useAuth registers the refresher (supabase.auth.getSession, which refreshes
// an expired session); without one the token is sent as is.
const TOKEN_REFRESH_MARGIN_S = 30
let sessionRefresher = null

export function setSessionRefresher(fn) {
  sessionRefresher = fn
}

function tokenExpiring(session) {
  const expiresAt = session?.expires_at
  return Number.isFinite(expiresAt) && expiresAt - Date.now() / 1000 < TOKEN_REFRESH_MARGIN_S
}

// options.background: the request runs on its own (polling, the automatic
// library refresh), not because the user did something. Its Spotify
// rate-limit / outage signals say so, so the app doesn't put up a banner
// about something the user didn't ask for (#327).
export function apiFetch(path, options = {}, session = null) {
  if (sessionRefresher && tokenExpiring(session)) {
    return Promise.resolve()
      .then(() => sessionRefresher())
      .catch(() => null)
      .then(fresh => send(path, options, fresh?.access_token ? fresh : session))
  }
  return send(path, options, session)
}

function send(path, options, session) {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: callerSignal, background = false, ...rest } = options
  const headers = {
    'Content-Type': 'application/json',
    ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    ...(rest.headers ?? {}),
  }
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  const onCallerAbort = () => controller.abort()
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort()
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true })
  }
  const cleanup = () => {
    clearTimeout(timer)
    callerSignal?.removeEventListener?.('abort', onCallerAbort)
  }
  // App health stats (#508): route pattern, status and time only.
  const method = rest.method ?? 'GET'
  const started = Date.now()
  return fetch(`${API}${path}`, { ...rest, headers, signal: controller.signal }).then(
    res => {
      cleanup()
      recordResponse(method, path, res, Date.now() - started)
      signalIfReauthRequired(res)
      signalIfRateLimited(res, background)
      signalIfSpotifyUnavailable(res, background)
      return res
    },
    err => {
      cleanup()
      if (timedOut || err?.name !== 'AbortError') {
        recordCall({ method, path, status: 0, ms: Date.now() - started, code: timedOut ? 'timeout' : 'network' })
      }
      throw timedOut ? timeoutError() : err
    },
  )
}
