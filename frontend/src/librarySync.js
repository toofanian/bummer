// Library sync (#232). Spotify is the source of truth for the album list; the
// backend keeps a copy in library_cache. A full sync pages through the whole
// Spotify library (one request per 50 albums), commits it, and re-reads it.
//
// Most app opens change nothing, so first fetch page 0 and compare it with the
// last full sync made on this device: Spotify lists saved albums newest first,
// so an added album changes page 0 and a removed one changes the total. If
// both match, and that sync is under a day old (to pick up metadata changes
// such as labels or covers), the cached library is current and we stop there.
//
// Explained to users in Settings → How it works (lib/howItWorks.js): change
// that entry when this changes.

import { jsonOrThrow } from './errors'

export const SYNC_FINGERPRINT_KEY = 'bsi_sync_fingerprint'
export const FULL_SYNC_MAX_AGE_MS = 24 * 60 * 60 * 1000

function readFingerprint(userId) {
  try {
    const all = JSON.parse(localStorage.getItem(SYNC_FINGERPRINT_KEY))
    return all?.[userId] ?? null
  } catch {
    return null
  }
}

function writeFingerprint(userId, fingerprint) {
  try {
    // One entry: a device rarely has more than one account, and stale ones
    // would just force a full sync.
    localStorage.setItem(SYNC_FINGERPRINT_KEY, JSON.stringify({ [userId]: fingerprint }))
  } catch { /* storage full or unavailable */ }
}

function pageIds(page) {
  return (page.albums ?? []).map(a => a.service_id)
}

function sameIds(a, b) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

// The library refresh that runs by itself (app open, back online) says
// nothing when it fails: the saved library stays on screen and it tries again
// after these delays, then waits for the next open or reconnect (#327).
export const QUIET_RETRY_DELAYS_MS = [15_000, 60_000, 300_000]

// Sync pages and the final commit can run long on big libraries (#236).
export const SYNC_TIMEOUT_MS = 90_000

async function fetchPage(api, offset) {
  const res = await api('/library/sync', { method: 'POST', body: JSON.stringify({ offset }), timeoutMs: SYNC_TIMEOUT_MS })
  // An error body has no `done` flag; without this the loop never ends.
  // jsonOrThrow keeps the backend's error code for the friendly message.
  return jsonOrThrow(res)
}

/**
 * api(path, options) → Response. Returns { skipped: true, albums: null } when
 * the library is unchanged, else { skipped: false, albums, joined, lastSynced }
 * with the fresh list (artists not yet flattened), the saved albums joined to
 * it, as [{ key, album_id }], and the server's last_synced for that list.
 */
export async function syncLibrary(api, { userId, hasServerCache, now = Date.now() }) {
  const first = await fetchPage(api, 0)
  const fingerprint = { total: first.spotify_total, ids: pageIds(first) }

  const last = userId ? readFingerprint(userId) : null
  if (
    hasServerCache && last &&
    last.total === fingerprint.total &&
    sameIds(last.ids ?? [], fingerprint.ids) &&
    now - last.syncedAt < FULL_SYNC_MAX_AGE_MS
  ) {
    return { skipped: true, albums: null }
  }

  let accumulated = first.albums ?? []
  let page = first
  while (!page.done) {
    page = await fetchPage(api, page.next_offset)
    accumulated = accumulated.concat(page.albums ?? [])
  }

  // Atomic commit: one write with every album. With the total Spotify gave,
  // so a sync that came back short (a page shifted by a change mid-sync)
  // keeps the albums it missed instead of reading them as removed.
  const commit = await api('/library/sync-complete', {
    method: 'POST',
    body: JSON.stringify({ albums: accumulated, expected_total: page.spotify_total }),
    timeoutMs: SYNC_TIMEOUT_MS,
  })

  // Re-read the authoritative list (the server dedupes).
  let albums = accumulated
  let lastSynced = null
  try {
    const fresh = await api('/library/albums', {}).then(r => r.json())
    if (fresh?.albums) {
      albums = fresh.albums
      lastSynced = fresh.last_synced ?? null
    }
  } catch { /* keep what we fetched */ }

  // Saved albums the server found in this library and joined to it (#397).
  let joined = []
  if (commit?.ok) {
    try {
      const body = await commit.json()
      if (Array.isArray(body?.joined)) joined = body.joined
    } catch { /* nothing joined that we know of */ }
  }

  if (commit?.ok && userId) writeFingerprint(userId, { ...fingerprint, syncedAt: now })
  return { skipped: false, albums, joined, lastSynced }
}
