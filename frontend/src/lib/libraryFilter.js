// The Library filter (#263): All albums, a user tag or folder, or one of the
// built-in Genres / Decades, or a rotation level (#312). Filters are
// { kind: 'tag'|'folder'|'genre'|'decade'|'rotation', id }
// or null for All albums. Pure functions only.

import { descendantFolderIds, filterAlbumsByTag, tagIdsForFilter } from './tagTree'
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

/**
 * The genres and decade the Library filter files one album under (#498),
 * for the album page: { genres: [name], decade: 1990 | null }.
 */
export function filedUnder(album, builtIn) {
  const genres = (builtIn?.genres ?? []).filter(g => g.albumIds.has(album.service_id)).map(g => g.name)
  return { genres, decade: decadeOf(album) }
}

/** The filter's tabs (#439): the user's tags, then the built-in groups. */
export const FILTER_TABS = [
  { id: 'tags', label: 'Tags' },
  { id: 'rotation', label: 'Rotation' },
  { id: 'genres', label: 'Genres' },
  { id: 'decades', label: 'Decades' },
]
export const isFilterTab = v => FILTER_TABS.some(t => t.id === v)

// Combined picks (#439) ---------------------------------------------------------
// The filter is a list of picks in four groups: tags and folders, genres,
// decades and rotation levels. Several picks in a group are any-of; the groups
// together are all-of (Calm or Rainy, and the 2000s or 2010s). Older callers
// pass a single filter or null; both read as a list.

/** 'tags' for a tag or folder, else the kind itself. */
export const pickGroup = kind => (kind === 'tag' || kind === 'folder' ? 'tags' : kind)

export function asPicks(filter) {
  if (!filter) return []
  return Array.isArray(filter) ? filter : [filter]
}

/** The picks in a group, in the order they were made. */
export function picksIn(filter, group) {
  return asPicks(filter).filter(p => pickGroup(p.kind) === group)
}

export const pickOf = (filter, pick) => asPicks(filter).some(p => sameFilter(p, pick))

/** Adds the pick if it isn't picked, else drops it. */
export function togglePick(filter, pick, ctx = {}) {
  const list = asPicks(filter)
  if (pickOf(list, pick)) return list.filter(p => !sameFilter(p, pick))
  // A folder and a tag or folder inside it would pick the same albums twice:
  // the newer pick replaces the other.
  const kept = pickGroup(pick.kind) === 'tags' ? list.filter(p => !nested(p, pick, ctx) && !nested(pick, p, ctx)) : list
  return [...kept, pick]
}

/** Whether tag-or-folder pick `inner` sits inside folder pick `outer`. */
function nested(inner, outer, ctx) {
  if (outer.kind !== 'folder' || pickGroup(inner.kind) !== 'tags' || sameFilter(inner, outer)) return false
  if (inner.kind === 'folder') return descendantFolderIds(outer.id, ctx.folders ?? []).has(inner.id)
  return tagIdsForFilter(outer, ctx.folders ?? [], ctx.collectionFoldersMap ?? {}).has(inner.id)
}

/** The picks whose tag, folder, genre or decade still exists. */
export function livePicks(filter, ctx = {}) {
  return asPicks(filter).filter(p => lookup(p, ctx) != null)
}

/**
 * Album counts per group, each over the albums that the other groups' picks
 * let through, so a count says what picking it would show:
 * { tags: Map(tagId -> n), genre: Map(id -> n), decade: Map(decade -> n), rotation: Map(level -> n) }
 */
export function facetCounts(albums = [], filter, ctx = {}) {
  const list = asPicks(filter)
  const base = group => filterLibraryAlbums(albums, list.filter(p => pickGroup(p.kind) !== group), ctx)
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1)

  const tags = new Map()
  for (const a of base('tags')) for (const id of new Set(ctx.albumCollectionMap?.[a.service_id] ?? [])) add(tags, id)

  const genre = new Map()
  const genreAlbums = base('genre')
  for (const g of ctx.builtIn?.genres ?? []) {
    let n = 0
    for (const a of genreAlbums) if (g.albumIds.has(a.service_id)) n++
    genre.set(g.id, n)
  }

  const decade = new Map()
  for (const a of base('decade')) {
    const d = decadeOf(a)
    if (d != null) add(decade, d)
  }

  const rotation = new Map()
  const map = ctx.rotationMap ?? {}
  for (const a of base('rotation')) add(rotation, map[a.service_id] ?? UNASSIGNED)

  return { tags, genre, decade, rotation }
}

export function filterLibraryAlbums(albums, filter, ctx = {}) {
  if (Array.isArray(filter)) {
    let out = albums
    for (const group of ['tags', 'genre', 'decade', 'rotation']) {
      const picks = picksIn(filter, group)
      if (!picks.length) continue
      // Any of the group's picks lets an album through.
      const keep = new Set(picks.flatMap(p => filterLibraryAlbums(out, p, ctx)).map(a => a.service_id))
      out = out.filter(a => keep.has(a.service_id))
    }
    return out
  }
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
  const names = asPicks(filter).map(p => lookup(p, ctx)?.name).filter(Boolean)
  return names.length ? names.join(' + ') : 'All albums'
}

// Whether what a filter points at still exists (every pick, for a list).
export function filterExistsIn(filter, ctx = {}) {
  return asPicks(filter).every(p => lookup(p, ctx) != null)
}
