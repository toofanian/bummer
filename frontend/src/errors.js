// One place that turns a failed request into something a person can read.
//
// The backend answers every failure with JSON { detail, code } (see
// backend/main.py). errorKind() folds codes, statuses and network failures
// into a handful of kinds; describeError() gives each kind on-brand copy.

export class ApiError extends Error {
  constructor({ status = 0, code = null, detail = null } = {}) {
    super(detail || `Request failed (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function errorFromResponse(res) {
  let body = null
  try { body = await res.clone().json() } catch { /* not JSON */ }
  return new ApiError({
    status: res.status,
    code: typeof body?.code === 'string' ? body.code : null,
    detail: typeof body?.detail === 'string' ? body.detail : null,
  })
}

// Throws an ApiError for a non-2xx response; returns the parsed JSON otherwise.
export async function jsonOrThrow(res) {
  if (!res.ok) throw await errorFromResponse(res)
  return res.json()
}

export function isNetworkError(err) {
  return err?.name === 'TimeoutError' || err instanceof TypeError
}

function browserOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

const SPOTIFY_DOWN_CODES = new Set(['spotify_unavailable', 'spotify_error'])
const RATE_LIMIT_CODES = new Set(['spotify_rate_limited', 'spotify_quota_exceeded'])

export function errorKind(err) {
  if (browserOffline()) return 'offline'
  if (err?.name === 'TimeoutError') return 'timeout'
  if (err instanceof TypeError) return 'network'
  if (err instanceof ApiError) {
    if (SPOTIFY_DOWN_CODES.has(err.code)) return 'spotify_down'
    if (RATE_LIMIT_CODES.has(err.code)) return 'rate_limited'
    if (err.code === 'spotify_reauth_required') return 'reauth'
    if (err.status >= 500) return 'server'
  }
  return 'unknown'
}

const COPY = {
  offline: {
    title: "You're offline",
    message: "Your saved library is still here. We'll sync again when you're back online.",
  },
  network: {
    title: "Can't reach Bummer",
    message: 'Check your connection and try again.',
  },
  timeout: {
    title: 'This is taking too long',
    message: 'The server didn’t answer in time. Try again in a moment.',
  },
  spotify_down: {
    title: "Spotify isn't responding",
    message: 'Spotify seems to be having trouble. Your saved library is unaffected. Try again shortly.',
  },
  rate_limited: {
    title: 'Spotify needs a breather',
    message: 'Spotify is rate-limiting us. Try again in a few minutes.',
  },
  reauth: {
    title: 'Reconnect Spotify',
    message: 'Your Spotify connection expired. Reconnect to keep syncing.',
  },
  server: {
    title: 'Something went wrong on our end',
    message: "It's not you. Try again in a moment.",
  },
  unknown: {
    title: 'Something went wrong',
    message: 'Try again in a moment.',
  },
}

export function describeError(errOrKind) {
  const kind = typeof errOrKind === 'string' ? errOrKind : errorKind(errOrKind)
  return { kind, ...(COPY[kind] ?? COPY.unknown) }
}
