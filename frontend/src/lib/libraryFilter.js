// The Library filter (#263): All albums, a user tag or folder, or one of the
// built-in Genres / Decades, or a rotation level (#312). Filters are
// { kind: 'tag'|'folder'|'genre'|'decade'|'rotation', id }
// or null for All albums. Pure functions only.

import { filterAlbumsByTag } from './tagTree'
import { decadeOf } from './organize'
import { UNASSIGNED, isRotationLevel, rotationLabel } from './rotation'

export const sameFilter = (a, b) => (!a && !b) || (!!a && !!b && a.kind === b.kind && a.id === b.id)

// A genre needs this many albums to be offered as a filter.
export const MIN_GENRE_ALBUMS = 3

const UPPER = new Set(['r&b', 'idm', 'edm', 'uk', 'us', 'dnb', 'ebm', 'mpb', 'nyc', 'la', 'dc'])

/** "midwest emo" -> "Midwest Emo", "alternative r&b" -> "Alternative R&B". */
export function genreLabel(genre) {
  return String(genre).replace(/[^\s-]+/g, w => (UPPER.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
}

const artistName = a => (typeof a === 'string' ? a : a?.name)

/**
 * { genres: [{ kind: 'genre', id, name, count, albumIds }], decades: [{ kind: 'decade', id, name, decade, count }] }
 * Genres are the artists' own Spotify genres (#284): an album is in every
 * genre any of its artists has. Only genres with MIN_GENRE_ALBUMS albums,
 * most albums first. Decades are every decade in the library, newest first.
 */
export function builtInFilters(albums = [], artistGenres = {}) {
  const byGenre = new Map()
  for (const album of albums) {
    const own = new Set()
    for (const artist of album.artists || []) {
      for (const g of artistGenres?.[artistName(artist)] || []) own.add(g)
    }
    for (const g of own) {
      if (!byGenre.has(g)) byGenre.set(g, new Set())
      byGenre.get(g).add(album.service_id)
    }
  }
  const genres = [...byGenre.entries()]
    .filter(([, ids]) => ids.size >= MIN_GENRE_ALBUMS)
    .map(([g, ids]) => ({ kind: 'genre', id: `genre:${g}`, name: genreLabel(g), count: ids.size, albumIds: ids }))
    .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name))

  const decadeCounts = new Map()
  for (const album of albums) {
    const d = decadeOf(album)
    if (d != null) decadeCounts.set(d, (decadeCounts.get(d) || 0) + 1)
  }
  const decades = [...decadeCounts.entries()]
    .sort((x, y) => y[0] - x[0])
    .map(([d, count]) => ({ kind: 'decade', id: d, name: `${d}s`, decade: d, count }))
  return { genres, decades }
}

export function filterLibraryAlbums(albums, filter, ctx = {}) {
  if (!filter) return albums
  if (filter.kind === 'genre') {
    const genre = ctx.builtIn?.genres.find(g => g.id === filter.id)
    return genre ? albums.filter(a => genre.albumIds.has(a.service_id)) : []
  }
  if (filter.kind === 'decade') return albums.filter(a => decadeOf(a) === filter.id)
  if (filter.kind === 'rotation') {
    const map = ctx.rotationMap ?? {}
    return albums.filter(a => (map[a.service_id] ?? UNASSIGNED) === filter.id)
  }
  return filterAlbumsByTag(albums, filter, ctx.folders ?? [], ctx.collectionFoldersMap ?? {}, ctx.albumCollectionMap ?? {})
}

function lookup(filter, ctx) {
  if (!filter) return null
  if (filter.kind === 'rotation') {
    return isRotationLevel(filter.id) || filter.id === UNASSIGNED ? { name: rotationLabel(filter.id) } : null
  }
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
