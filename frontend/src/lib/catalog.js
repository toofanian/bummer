// Spotify catalog browsing (#365): what's on Spotify beyond the library.
// Pure helpers plus a small session cache around the /catalog routes.

export const ALBUM_TYPES = [
  { value: 'all', label: 'All' },
  { value: 'album', label: 'Albums' },
  { value: 'single', label: 'Singles & EPs' },
  { value: 'compilation', label: 'Compilations' },
]

export function filterByType(albums, type) {
  if (!type || type === 'all') return albums
  return albums.filter(a => a.album_type === type)
}

const nameOf = a => (typeof a === 'string' ? a : a?.name) ?? ''
const norm = s => String(s ?? '').trim().toLowerCase()
const titleKey = album => `${norm(album.name)}|${norm(nameOf((album.artists ?? [])[0]))}`

// Spotify often has more than one release of an album (another market, a
// reissue), so an album also counts as owned when its title and first artist
// match one in the library.
export function libraryIndex(albums) {
  return {
    ids: new Set(albums.map(a => a.service_id)),
    titles: new Set(albums.map(titleKey)),
  }
}

export function isInLibrary(index, album) {
  return index.ids.has(album.service_id) || index.titles.has(titleKey(album))
}

// Library albums from the server carry { name, id } artists; the app keeps
// only names, so the ids are kept here for opening an artist's discography.
export function artistIdMap(rawAlbums) {
  const out = {}
  for (const album of rawAlbums ?? []) {
    for (const a of album.artists ?? []) {
      if (a && typeof a === 'object' && a.id && a.name) out[a.name] = a.id
    }
  }
  return out
}

const q = s => encodeURIComponent(s)

/**
 * getJson(path) / postJson(path) answer parsed JSON or throw.
 * Results are kept for the session; a failed load is not.
 */
export function createCatalog({ getJson, postJson }) {
  const cache = new Map()
  function once(key, load) {
    if (!cache.has(key)) {
      const p = load()
      cache.set(key, p)
      p.catch(() => { if (cache.get(key) === p) cache.delete(key) })
    }
    return cache.get(key)
  }

  function search(text) {
    return once(`search:${text}`, () => getJson(`/catalog/search?q=${q(text)}`))
  }

  async function artist({ id, name }) {
    let artistId = id
    if (!artistId) {
      const found = await search(name)
      artistId = (found.artists ?? []).find(a => norm(a.name) === norm(name))?.id
      if (!artistId) return { artist: null, albums: [] }
    }
    return once(`artist:${artistId}`, () => getJson(`/catalog/artists/${q(artistId)}`))
  }

  return {
    search,
    artist,
    label: name => once(`label:${name}`, () => getJson(`/catalog/labels/albums?name=${q(name)}`)),
    album: id => once(`album:${id}`, () => getJson(`/catalog/albums/${q(id)}`)),
    save: async id => (await postJson(`/catalog/albums/${q(id)}/save`)).album,
  }
}
