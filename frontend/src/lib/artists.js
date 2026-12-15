// Artist grouping for the Library "Artists" sub-view. Mirrors the Labels v2
// browse/page model (#210); shared helpers live in libraryGroups.js.

import { artistNames } from './libraryGroups'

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
