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

  // A list that comes a page at a time (#562): the albums so far, and
  // more(), which loads the next page and answers the longer list (each
  // album once), or null once there is nothing left. Pages are kept too.
  function paged(key, loadPage, extra = {}) {
    const pageAt = (offset, before) => once(`${key}@${offset}`, async () => {
      const { albums, next } = await loadPage(offset)
      const seen = new Set(before.map(a => a.service_id))
      const all = before.concat(albums.filter(a => !seen.has(a.service_id) && seen.add(a.service_id)))
      return { ...extra, albums: all, more: next == null ? null : () => pageAt(next, all) }
    })
    return pageAt(0, [])
  }

  async function artist({ id = null, name }) {
    let mbid = isMbKey(id) ? mbidFromKey(id) : null
    let artistName = name
    if (!mbid) {
      const found = (await client.searchArtists(name)).find(a => norm(a.name) === norm(name))
      if (!found) return { artist: null, albums: [], more: null }
      mbid = mbidFromKey(found.id)
      artistName = found.name
    }
    return once(`artist:${mbid}`, () => paged(
      `artist:${mbid}`,
      offset => client.getArtistAlbums(mbid, { offset }),
      { artist: { id: `mb:${mbid}`, name: artistName, image_url: null } },
    ))
  }

  // artists: names of the library's artists on the label, to tell apart
  // labels that share its name (#562).
  function label(name, { artists = [] } = {}) {
    return once(`label:${labelKey(name)}`, async () => {
      const matches = (await client.searchLabels(name)).filter(l => labelKey(l.name) === labelKey(name))
      if (!matches.length) return { albums: [], more: null }
      let found = matches[0]
      if (matches.length > 1 && artists.length) {
        const ids = await client.labelIdsForArtists(name, artists)
        found = ids.map(id => matches.find(l => l.id === id)).find(Boolean) ?? found
      }
      const mbid = mbidFromKey(found.id)
      return paged(`label:${mbid}`, offset => client.getLabelAlbums(mbid, { offset }))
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
