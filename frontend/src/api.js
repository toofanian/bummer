const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

// Fired on window when the backend answers 401 { code: 'spotify_reauth_required' }:
// the stored Spotify token is missing or dead and the user has to reconnect.
export const SPOTIFY_REAUTH_EVENT = 'spotify-reauth-required'

async function signalIfReauthRequired(res) {
  if (res?.status !== 401 || typeof res.clone !== 'function') return
  try {
    const body = await res.clone().json()
    if (body?.code === 'spotify_reauth_required') {
      window.dispatchEvent(new Event(SPOTIFY_REAUTH_EVENT))
    }
  } catch { /* non-JSON 401 — not ours */ }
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

async function signalIfRateLimited(res) {
  if (res?.status !== 503 || typeof res.clone !== 'function') return
  try {
    const body = await res.clone().json()
    if (!RATE_LIMIT_CODES.has(body?.code)) return
    const seconds = Math.min(
      Number.isFinite(body.retry_after) && body.retry_after > 0 ? body.retry_after : DEFAULT_BACKOFF_S,
      MAX_BACKOFF_S,
    )
    rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + seconds * 1000)
    window.dispatchEvent(
      new CustomEvent(SPOTIFY_RATE_LIMITED_EVENT, { detail: { until: rateLimitedUntil } })
    )
  } catch { /* non-JSON 503 — not ours */ }
}

export function apiFetch(path, options = {}, session = null) {
  const headers = {
    'Content-Type': 'application/json',
    ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    ...(options.headers ?? {}),
  }
  return fetch(`${API}${path}`, { ...options, headers }).then(res => {
    signalIfReauthRequired(res)
    signalIfRateLimited(res)
    return res
  })
}
