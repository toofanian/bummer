// Spotify's catalogue for Library search (#397), now only the fallback when
// MusicBrainz is busy, slow or finds nothing (lib/primarySearch.js, #551):
// albums and artists via backend /library/spotify-search. No label search.

const norm = s => String(s ?? '').trim().toLowerCase()

export function createSpotifySearch({ apiFetch }) {
  const cache = new Map()
  function find(type, text) {
    const key = `${type}:${norm(text)}`
    if (!cache.has(key)) {
      const p = (async () => {
        const res = await apiFetch(`/library/spotify-search?q=${encodeURIComponent(text.trim())}&type=${type}`)
        if (!res.ok) throw new Error(`search failed: ${res.status}`)
        const body = await res.json()
        return (type === 'artist' ? body.artists : body.albums) ?? []
      })()
      cache.set(key, p)
      p.catch(() => { if (cache.get(key) === p) cache.delete(key) })
    }
    return cache.get(key)
  }
  return {
    name: 'Spotify',
    albums: text => find('album', text),
    artists: text => find('artist', text),
    labels: null,
  }
}
