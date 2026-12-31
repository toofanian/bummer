// The backend's routes, as patterns (#508). App health stats name a request
// by its route pattern only ("GET /library/albums/{album_id}/tracks"), never
// by its real path, so no album id, label name or search text is sent.
// backend/tests/test_usage.py fails if this list and the backend's differ:
// add a new route here when you add it there.
export const ROUTES = [
  'DELETE /auth/account',
  'GET /auth/apple-music/developer-token',
  'GET /auth/apple-music/status',
  'DELETE /auth/apple-music/token',
  'POST /auth/apple-music/token',
  'GET /auth/callback-proxy',
  'POST /auth/preview-login',
  'POST /auth/redeem-invite',
  'POST /auth/refresh-spotify-token',
  'GET /auth/spotify-status',
  'DELETE /auth/spotify-token',
  'POST /auth/spotify-token',
  'GET /collection-folders',
  'GET /collections',
  'POST /collections',
  'GET /collections/album-index',
  'PUT /collections/reorder',
  'DELETE /collections/{collection_id}',
  'PATCH /collections/{collection_id}',
  'GET /collections/{collection_id}/albums',
  'POST /collections/{collection_id}/albums',
  'POST /collections/{collection_id}/albums/bulk',
  'PUT /collections/{collection_id}/albums/reorder',
  'DELETE /collections/{collection_id}/albums/{album_id}',
  'PUT /collections/{collection_id}/cover',
  'PUT /collections/{collection_id}/description',
  'PUT /collections/{collection_id}/folders',
  'GET /digest/changelog',
  'GET /digest/history',
  'GET /digest/stats',
  'GET /export',
  'GET /folders',
  'POST /folders',
  'PUT /folders/reorder',
  'DELETE /folders/{folder_id}',
  'PATCH /folders/{folder_id}',
  'PUT /folders/{folder_id}/move',
  'GET /health',
  'GET /home',
  'POST /home/history/log',
  'POST /home/history/sync',
  'GET /labels/aliases',
  'DELETE /labels/aliases/{raw_key}',
  'PUT /labels/aliases/{raw_key}',
  'GET /library/albums',
  'POST /library/albums',
  'POST /library/albums/to-spotify',
  'GET /library/albums/{album_id}/stats',
  'GET /library/albums/{album_id}/tracks',
  'DELETE /library/albums/{album_key}',
  'GET /library/artist-genres',
  'GET /library/artist-images',
  'POST /library/label-logos',
  'GET /library/listen-counts',
  'POST /library/spotify-albums/{album_id}',
  'GET /library/spotify-search',
  'POST /library/sync',
  'POST /library/sync-complete',
  'GET /metadata/all',
  'DELETE /metadata/{album_id}/rotation',
  'PUT /metadata/{album_id}/rotation',
  'DELETE /metadata/{album_id}/tier',
  'PUT /metadata/{album_id}/tier',
  'POST /onboarding/check-client-id',
  'DELETE /onboarding/progress',
  'GET /onboarding/progress',
  'PUT /onboarding/progress',
  'GET /onboarding/test-connection',
  'GET /playback/devices',
  'POST /playback/next',
  'PUT /playback/pause',
  'PUT /playback/play',
  'POST /playback/previous',
  'GET /playback/queue',
  'PUT /playback/seek',
  'GET /playback/state',
  'PUT /playback/transfer',
  'PUT /playback/volume',
  'GET /release-notes',
  'GET /startup',
]

const compiled = ROUTES.map(route => {
  const [method, pattern] = route.split(' ')
  const parts = pattern.split('/').slice(1)
  return { route, method, parts }
})

function matches(parts, segments) {
  if (parts.length !== segments.length) {
    // A trailing {raw_key} (label aliases) can hold slashes.
    const last = parts[parts.length - 1]
    if (last !== '{raw_key}' || segments.length < parts.length) return false
  }
  return parts.every((p, i) => p.startsWith('{') || p === segments[i])
}

// "PUT", "/labels/aliases/Sub%20Pop?x=1" -> "PUT /labels/aliases/{raw_key}".
// Exact routes win over ones with a {param} in the same place. Unknown -> null.
export function routePattern(method, path) {
  const m = String(method || 'GET').toUpperCase()
  const segments = String(path).split('?')[0].split('#')[0].replace(/\/+$/, '').split('/').slice(1)
  let best = null
  let bestScore = -1
  for (const c of compiled) {
    if (c.method !== m || !matches(c.parts, segments)) continue
    const score = c.parts.filter(p => !p.startsWith('{')).length
    if (score > bestScore) { best = c.route; bestScore = score }
  }
  return best
}
