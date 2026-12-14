// Artist grouping for the Library "Artists" sub-view. Mirrors the Labels v2
// browse/page model (#210); shared helpers live in libraryGroups.js.

import { artistNames, playsOf, eraOf } from './libraryGroups'
import { groupByLabel } from './labels'

// [{ key, name, kind: 'artist', albums }], A–Z.
export function groupByArtist(albums) {
  const map = new Map()
  for (const album of albums) {
    for (const name of new Set(artistNames(album))) {
      if (!map.has(name)) map.set(name, [])
      map.get(name).push(album)
    }
  }
  return [...map.entries()]
    .map(([name, albums]) => ({ key: name, name, kind: 'artist', albums }))
    .sort((a, b) => a.name.localeCompare(b.name))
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
