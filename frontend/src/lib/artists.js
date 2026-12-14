// Artist grouping for the Library "Artists" sub-view. Mirrors the Labels v2
// browse/page model (#210); shared helpers live in libraryGroups.js.

import {
  playsOf,
  eraOf,
  artistKey,
  resolveArtistAlias,
  albumArtistGroups,
  mostCommon,
} from './libraryGroups'
import { groupByLabel, aliasedFrom } from './labels'

export const SINGLE_ALBUM_ARTISTS = 'Single-album artists'

// Group key for a raw artist name, through the user's aliases. Used to open an
// artist page from an album row or search, which only know the raw name.
export function resolveArtistKey(name, aliases = {}) {
  return resolveArtistAlias(artistKey(name), aliases).key
}

// [{ key, name, kind: 'artist'|'singletons', albums, aliasedFrom, imageName }],
// A–Z, with the one-album bucket last when `singletons` is on. Names group by
// normalized key, then aliases (rename/merge, #228) apply. imageName is the
// Spotify spelling to look up the profile photo with: the group's own most
// common spelling, or the most common spelling merged into it after a rename.
export function groupByArtist(albums, aliases = {}, { singletons = false } = {}) {
  aliases = aliases || {}
  const groups = new Map()
  const sources = new Map() // raw key → { spelling: count }
  for (const album of albums) {
    for (const [key, { rawKey, spelling, canonical }] of albumArtistGroups(album, aliases)) {
      let g = groups.get(key)
      if (!g) {
        g = { key, albums: [], ids: new Set(), counts: {}, own: {}, canonical: null, from: new Set(), rawKeys: new Set() }
        groups.set(key, g)
      }
      if (g.ids.has(album.service_id)) continue
      g.ids.add(album.service_id)
      g.albums.push(album)
      g.counts[spelling] = (g.counts[spelling] ?? 0) + 1
      if (rawKey === key) g.own[spelling] = (g.own[spelling] ?? 0) + 1
      g.rawKeys.add(rawKey)
      if (canonical) {
        g.canonical = canonical
        g.from.add(rawKey)
      }
      if (!sources.has(rawKey)) sources.set(rawKey, {})
      const src = sources.get(rawKey)
      src[spelling] = (src[spelling] ?? 0) + 1
    }
  }

  let result = [...groups.values()]
    .map(g => ({
      key: g.key,
      name: g.canonical ?? mostCommon(g.counts),
      kind: 'artist',
      albums: g.albums,
      aliasedFrom: aliasedFrom(g, sources),
      imageName: mostCommon(g.own) ?? mostCommon(g.counts),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!singletons) return result

  const singles = result.filter(g => g.albums.length === 1)
  result = result.filter(g => g.albums.length !== 1)
  if (singles.length) {
    const seen = new Set()
    const singleAlbums = []
    for (const g of singles) {
      for (const a of g.albums) {
        if (!seen.has(a.service_id)) { seen.add(a.service_id); singleAlbums.push(a) }
      }
    }
    result.push({ key: '__singletons', name: SINGLE_ALBUM_ARTISTS, kind: 'singletons', albums: singleAlbums, aliasedFrom: [] })
  }
  return result
}

// Label sections for an artist's albums, using the same cleaned grouping and
// aliases as the Labels tab. Real labels by album count, then Self-released, Unknown.
export function groupAlbumsByLabel(albums, aliases = {}) {
  const groups = groupByLabel(albums, aliases)
  const real = groups
    .filter(g => g.kind === 'label')
    .sort((a, b) => b.albums.length - a.albums.length || a.name.localeCompare(b.name))
  const tail = groups.filter(g => g.kind !== 'label')
  return [...real, ...tail].map(g => ({ name: g.name, albums: g.albums }))
}

export function artistStats(group, listenCounts = {}, aliases = {}) {
  const albums = group.albums ?? []
  const labels = groupByLabel(albums, aliases).filter(g => g.kind === 'label')
  let topLabel = null
  let best = null
  for (const g of labels) {
    const s = { albums: g.albums.length, plays: playsOf(g.albums, listenCounts) }
    if (
      !best ||
      s.albums > best.albums ||
      (s.albums === best.albums && s.plays > best.plays)
    ) {
      topLabel = g.name
      best = s
    }
  }
  return {
    albums: albums.length,
    labels: labels.length,
    ...eraOf(albums),
    plays: playsOf(albums, listenCounts),
    topLabel,
  }
}
