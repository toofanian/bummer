// Playback state straight from Spotify (#533).
//
// The app polls what's playing every 5 to 10 s while it's on screen. Through
// the backend each poll was one Vercel function invocation, about 60% of all
// of them, and Vercel Hobby includes 1M a month with no way to buy more. The
// browser already holds the user's Spotify access token (their own Client
// ID, PKCE), so it asks Spotify itself. Spotify's quota is per developer
// account, and every user is their own app, so nothing is shared.
//
// The backend still refreshes the token (it holds the refresh token), about
// once an hour, and every player command (play, pause, skip...) still goes
// through it. Anything this can't handle (no token to be had, Spotify
// rejecting the token after a refresh) returns null, and the caller asks the
// backend route, which handles reconnecting.

import { apiFetch, noteSpotifyRateLimit } from '../api'

export const PLAYER_URL = 'https://api.spotify.com/v1/me/player'
const TOKEN_KEY = 'spotify_access_token'
const EXPIRES_KEY = 'spotify_expires_at'
// Swap the token this long before Spotify says it expires.
const EXPIRY_MARGIN_MS = 60_000

const IDLE = Object.freeze({ is_playing: false, context_uri: null, track: null, device: null })

// The same shape GET /playback/state answers (backend/routers/playback.py).
export function shapePlayback(state) {
  const item = state?.item
  if (!item) return { ...IDLE }
  const album = item.album ?? {}
  const device = state.device
  return {
    is_playing: state.is_playing ?? false,
    context_uri: state.context?.uri ?? null,
    track: {
      service_id: item.id ?? null,
      linked_from_service_id: item.linked_from?.id ?? null,
      name: item.name,
      album: album.name,
      album_service_id: album.id ?? null,
      artists: (item.artists ?? []).map(a => a.name),
      progress_ms: state.progress_ms ?? null,
      duration_ms: item.duration_ms ?? null,
      image_url: album.images?.[0]?.url ?? null,
    },
    device: device
      ? { id: device.id ?? null, name: device.name, type: device.type, volume_percent: device.volume_percent ?? null }
      : null,
  }
}

function storedToken() {
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    const expiresAt = Number(localStorage.getItem(EXPIRES_KEY) ?? 0)
    return token && Date.now() < expiresAt - EXPIRY_MARGIN_MS ? token : null
  } catch {
    return null
  }
}

function forgetToken() {
  try { localStorage.removeItem(TOKEN_KEY) } catch { /* storage blocked */ }
}

let refreshing = null

// One refresh at a time, however many polls ask.
function refreshToken(session) {
  if (!refreshing) {
    refreshing = apiFetch('/auth/refresh-spotify-token', { method: 'POST', background: true }, session)
      .then(async res => {
        if (!res?.ok) return null
        const { access_token: token, expires_at: expiresAt } = await res.json()
        if (!token) return null
        try {
          localStorage.setItem(TOKEN_KEY, token)
          localStorage.setItem(EXPIRES_KEY, String(new Date(expiresAt).getTime()))
        } catch { /* storage blocked: still usable for this poll */ }
        return token
      })
      .catch(() => null)
      .finally(() => { refreshing = null })
  }
  return refreshing
}

// Test hook: module state outlives a single test.
export function resetDirectPlayback() {
  refreshing = null
}

async function askSpotify(token) {
  return fetch(PLAYER_URL, { headers: { Authorization: `Bearer ${token}` } })
}

/**
 * The playback state, from Spotify itself.
 * Returns { data } on success, { failed: true } for a poll that failed
 * (Spotify down, rate limited, network), or null when the caller should ask
 * the backend instead.
 */
export async function fetchPlaybackDirect(session) {
  let token = storedToken() ?? await refreshToken(session)
  if (!token) return null
  try {
    let res = await askSpotify(token)
    if (res.status === 401) {
      forgetToken()
      const fresh = await refreshToken(session)
      if (!fresh || fresh === token) return null
      token = fresh
      res = await askSpotify(token)
      if (res.status === 401) return null
    }
    if (res.status === 204) return { data: { ...IDLE } }
    if (res.status === 429) {
      noteSpotifyRateLimit(Number(res.headers.get('Retry-After')), { background: true })
      return { failed: true }
    }
    if (!res.ok) return { failed: true }
    return { data: shapePlayback(await res.json()) }
  } catch {
    return { failed: true }
  }
}
