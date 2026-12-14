// Artist grouping for the Library "Artists" sub-view. Mirrors the Labels v2
// browse/page model (#210); shared helpers live in libraryGroups.js.

import { artistNames, playsOf, eraOf } from './libraryGroups'
import { groupByLabel } from './labels'

export const SINGLE_ALBUM_ARTISTS = 'Single-album artists'

// [{ key, name, kind: 'artist'|'singletons', albums }], A–Z, with the
// one-album bucket last when `singletons` is on.
export function groupByArtist(albums, { singletons = false } = {}) {
  const map = new Map()
  for (const album of albums) {
    for (const name of new Set(artistNames(album))) {
      if (!map.has(name)) map.set(name, [])
      map.get(name).push(album)
    }
  }
  let groups = [...map.entries()]
    .map(([name, albums]) => ({ key: name, name, kind: 'artist', albums }))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!singletons) return groups

  const singles = groups.filter(g => g.albums.length === 1)
  groups = groups.filter(g => g.albums.length !== 1)
  if (singles.length) {
    const seen = new Set()
    const singleAlbums = []
    for (const g of singles) {
      for (const a of g.albums) {
        if (!seen.has(a.service_id)) { seen.add(a.service_id); singleAlbums.push(a) }
      }
    }
    groups.push({ key: '__singletons', name: SINGLE_ALBUM_ARTISTS, kind: 'singletons', albums: singleAlbums })
  }
  return groups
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
