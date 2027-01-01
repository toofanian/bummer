// Album catalogue browsing beyond the library (#365, #397): MusicBrainz,
// searched from the browser (lib/musicbrainz.js). Pure helpers plus a small
// session cache over the client. Works with any streaming service, or none.

import { isMbKey, mbidFromKey } from './musicbrainz'

export const ALBUM_TYPES = [
  { value: 'all', label: 'All' },
  { value: 'album', label: 'Albums' },
  { value: 'ep', label: 'EPs' },
]

export function filterByType(albums, type) {
  if (!type || type === 'all') return albums
  return albums.filter(a => a.album_type === type)
}

const nameOf = a => (typeof a === 'string' ? a : a?.name) ?? ''
const norm = s => String(s ?? '').trim().toLowerCase()
// Like the backend's spotify_match.normalize: accents and punctuation
// dropped, "&" as "and", and a remaster note at the end of a title set aside
// ("Abbey Road (Remastered 2019)" is "Abbey Road"; deluxe or live is not).
const plain = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}_\s]/gu, ' ').split(/\s+/).filter(Boolean).join(' ')
const REMASTER = /\s+(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+(?:version|edition))?$/
const titleKey = album => `${plain(album.name).replace(REMASTER, '')}|${plain(nameOf((album.artists ?? [])[0]))}`
// Label names without the usual suffixes ("Blue Note Records" = "Blue Note").
const labelKey = s => norm(s).replace(/\s+(records|recordings|music|ltd\.?|inc\.?)$/, '')

// The same album can be in the library under another id (a Spotify album, or
// another release), so an album also counts as owned when its title and
// first artist match one in the library.
export function libraryIndex(albums) {
  return {
    ids: new Set(albums.map(a => a.service_id)),
    titles: new Set(albums.map(titleKey)),
  }
}

export function isInLibrary(index, album) {
  return index.ids.has(album.service_id) || index.titles.has(titleKey(album))
}

/** client: the MusicBrainz client (createMusicBrainz). */
export function createCatalog({ client }) {
  const cache = new Map()
  function once(key, load) {
    if (!cache.has(key)) {
      const p = load()
      cache.set(key, p)
      p.catch(() => { if (cache.get(key) === p) cache.delete(key) })
    }
    return cache.get(key)
  }

  // One request: albums, plus the artists credited on them whose name
  // matches the text (no separate artist search to wait for).
  function search(text) {
    return once(`search:${norm(text)}`, async () => {
      const albums = await client.searchAlbums(text)
      const q = norm(text)
      const artists = new Map()
      for (const album of albums) {
        for (const a of album.artists ?? []) {
          const n = norm(a.name)
          if (a.id && n && (n.includes(q) || q.includes(n)) && !artists.has(a.id)) {
            artists.set(a.id, { id: a.id, name: a.name, image_url: null })
          }
        }
      }
      return { artists: [...artists.values()], albums }
    })
  }

  async function artist({ id = null, name }) {
    let mbid = isMbKey(id) ? mbidFromKey(id) : null
    let artistName = name
    if (!mbid) {
      const found = (await client.searchArtists(name)).find(a => norm(a.name) === norm(name))
      if (!found) return { artist: null, albums: [] }
      mbid = mbidFromKey(found.id)
      artistName = found.name
    }
    return once(`artist:${mbid}`, async () => ({
      artist: { id: `mb:${mbid}`, name: artistName, image_url: null },
      albums: await client.getArtistAlbums(mbid),
    }))
  }

  function label(name) {
    return once(`label:${labelKey(name)}`, async () => {
      const found = (await client.searchLabels(name)).find(l => labelKey(l.name) === labelKey(name))
      if (!found) return { albums: [] }
      return { albums: await client.getLabelAlbums(mbidFromKey(found.id)) }
    })
  }

  // Library search's section after your own matches (#397), when no
  // service with a catalogue of its own is connected: "More music".
  const more = {
    name: null,
    albums: text => search(text).then(res => res.albums),
    artists: text => once(`artists:${norm(text)}`, async () =>
      (await client.searchArtists(text)).map(a => ({ id: a.id, name: a.name, image_url: null }))),
    labels: text => once(`labels:${norm(text)}`, async () =>
      (await client.searchLabels(text)).map(l => ({ id: l.id, name: l.name }))),
  }

  return {
    search,
    more,
    artist,
    label,
    album: key => once(`album:${key}`, () => client.getAlbum(mbidFromKey(key))),
  }
}
