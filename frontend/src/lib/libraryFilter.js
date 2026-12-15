// The Library filter (#263): All albums, a user tag or folder, or one of the
// built-in Genres / Decades. Filters are { kind: 'tag'|'folder'|'genre'|'decade', id }
// or null for All albums. Pure functions only.

import { buildGenreBins } from './builtInCollections'
import { filterAlbumsByTag } from './tagTree'
import { decadeOf } from './organize'

export const sameFilter = (a, b) => (!a && !b) || (!!a && !!b && a.kind === b.kind && a.id === b.id)

/**
 * { genres: [{ kind: 'genre', id, name, albumIds }], decades: [{ kind: 'decade', id, name, decade }] }
 * Genres follow the built-in genre bins (enough albums to be worth a filter);
 * decades are every decade in the library, newest first.
 */
export function builtInFilters(albums = [], artistGenres = {}) {
  const genres = buildGenreBins(albums, artistGenres).map(bin => ({
    kind: 'genre',
    id: bin.id,
    name: bin.name,
    albumIds: new Set(bin.albums.map(a => a.service_id)),
  }))
  const decadeSet = new Set()
  for (const album of albums) {
    const d = decadeOf(album)
    if (d != null) decadeSet.add(d)
  }
  const decades = [...decadeSet].sort((a, b) => b - a).map(d => ({ kind: 'decade', id: d, name: `${d}s`, decade: d }))
  return { genres, decades }
}

export function filterLibraryAlbums(albums, filter, ctx = {}) {
  if (!filter) return albums
  if (filter.kind === 'genre') {
    const genre = ctx.builtIn?.genres.find(g => g.id === filter.id)
    return genre ? albums.filter(a => genre.albumIds.has(a.service_id)) : []
  }
  if (filter.kind === 'decade') return albums.filter(a => decadeOf(a) === filter.id)
  return filterAlbumsByTag(albums, filter, ctx.folders ?? [], ctx.collectionFoldersMap ?? {}, ctx.albumCollectionMap ?? {})
}

function lookup(filter, ctx) {
  if (!filter) return null
  const list = {
    tag: ctx.collections,
    folder: ctx.folders,
    genre: ctx.builtIn?.genres,
    decade: ctx.builtIn?.decades,
  }[filter.kind] ?? []
  return list.find(x => x.id === filter.id) ?? null
}

export function filterLabel(filter, ctx = {}) {
  return lookup(filter, ctx)?.name ?? 'All albums'
}

// Whether what a filter points at still exists.
export function filterExistsIn(filter, ctx = {}) {
  return !filter || lookup(filter, ctx) != null
}
