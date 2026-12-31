// Plain names for what the health dashboard (#508) counts. Stats store route
// patterns, screen slugs and error codes; the dashboard shows these instead.

// Requests that mean someone used a feature. Everything else (polling,
// loading) only counts toward speed.
export const FEATURES = [
  ['PUT /playback/play', 'Play'],
  ['POST /playback/next', 'Skip'],
  ['PUT /playback/transfer', 'Switch device'],
  ['POST /collections/{collection_id}/albums', 'Tag an album'],
  ['POST /collections/{collection_id}/albums/bulk', 'Tag several albums'],
  ['DELETE /collections/{collection_id}/albums/{album_id}', 'Untag an album'],
  ['POST /collections', 'Make a tag'],
  ['PUT /metadata/{album_id}/rotation', 'Set rotation'],
  ['GET /library/spotify-search', 'Search the catalogue'],
  ['POST /library/albums', 'Save an album'],
  ['DELETE /library/albums/{album_key}', 'Remove an album'],
  ['POST /library/albums/to-spotify', 'Add to Spotify'],
  ['PUT /labels/aliases/{raw_key}', 'Rename a label'],
  ['POST /folders', 'Make a folder'],
  ['GET /export', 'Export'],
]
const FEATURE_NAMES = new Map(FEATURES)

export function featureName(route) {
  return FEATURE_NAMES.get(route) ?? null
}

const SCREENS = {
  home: 'Home',
  'library-albums': 'Library',
  'library-artists': 'Artists',
  'library-labels': 'Labels',
  'library-search': 'Library search',
  digest: 'Digest',
  settings: 'Settings',
  album: 'Album page',
  artist: 'Artist page',
  label: 'Label page',
  'spotify-artist': 'Catalogue artist',
  'spotify-label': 'Catalogue label',
  'now-playing': 'Now playing',
  'folder-manager': 'Folders',
  health: 'Health',
}

export function screenName(slug) {
  return SCREENS[slug] ?? slug
}

const ERRORS = {
  spotify_reauth_required: 'Spotify needs reconnecting',
  spotify_unavailable: 'Spotify not responding',
  spotify_rate_limited: 'Spotify rate limit',
  spotify_quota_exceeded: 'Spotify daily quota',
  spotify_error: 'Spotify error',
  server_error: 'Server error',
  database_unavailable: 'Database unreachable',
  sync_failed: 'Library sync failed',
  network: 'Connection dropped',
  timeout: 'Request timed out',
  http_0: 'Connection dropped',
  http_401: 'Signed out',
  http_403: 'Refused',
  http_404: 'Not found',
  http_422: 'Bad request',
  http_429: 'Too many requests',
  http_500: 'Server error',
}

export function errorName(key) {
  if (ERRORS[key]) return ERRORS[key]
  if (key?.startsWith('crash:')) return `App crash (${key.slice(6)})`
  if (key?.startsWith('http_')) return `HTTP ${key.slice(5)}`
  return key
}

export const FUNNEL = [
  ['signed_up', 'Signed up'],
  ['connected', 'Connected Spotify'],
  ['has_music', 'Has music'],
  ['played', 'Played an album'],
  ['organized', 'Tagged or rotated'],
  ['returned', 'Came back'],
]

const STEPS = {
  why: 'Why Spotify',
  login: 'Spotify login',
  create: 'Create the app',
  details: 'Create the app',
  redirect: 'Create the app',
  save: 'Create the app',
  client_id: 'Client ID',
  connect: 'Connect',
  test: 'Connect',
}

export function stepName(step) {
  return STEPS[step] ?? step
}

// "GET /library/albums/{album_id}/tracks" -> "GET /library/albums/…/tracks"
export function shortRoute(route) {
  return String(route ?? '').replace(/\{[^}]+\}/g, '…')
}

export function formatMs(ms) {
  if (ms == null) return '–'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`
}

export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const m = Math.max(0, Math.round((now - t) / 60000))
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h`
  return `${Math.round(h / 24)}d`
}
