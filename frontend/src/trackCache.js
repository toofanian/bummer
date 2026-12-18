// Album track lists don't change, so fetch each one once per session (#232).
// Re-expanding an album, or opening Now Playing for an album already expanded
// in the list, is instant. In-flight requests are shared; failures are not
// cached.

const cache = new Map() // albumId -> Promise<tracks>
const loaded = new Map() // albumId -> tracks, once the promise has resolved

export function cachedTracks(albumId, fetcher) {
  if (!cache.has(albumId)) {
    const promise = Promise.resolve()
      .then(() => fetcher(albumId))
      .then(tracks => {
        if (!Array.isArray(tracks)) cache.delete(albumId)
        else loaded.set(albumId, tracks)
        return tracks
      }, err => {
        cache.delete(albumId)
        throw err
      })
    cache.set(albumId, promise)
  }
  return cache.get(albumId)
}

// A track list that has already loaded, or null: for a guess that can't wait
// (the optimistic skip, #344).
export function peekTracks(albumId) {
  return loaded.get(albumId) ?? null
}

// Test hook: module state outlives a single test.
export function resetTrackCache() {
  cache.clear()
  loaded.clear()
}
