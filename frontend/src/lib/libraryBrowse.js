// Artists and Labels tabs of the Library (#263). Each row is an artist or a
// label with the albums that pass the current filter ("matching") out of all
// of theirs ("total"), so a filter on albums carries over to artists and
// labels. Pure functions only.

import { groupByArtist } from './artists'
import { groupByLabel } from './labels'
import { artistNames } from './libraryGroups'
import { collator } from './organize'

export const GROUP_ORGANIZE_OPTIONS = [
  { value: 'none', label: 'None', description: 'A–Z by name' },
  { value: 'added', label: 'Added', description: 'Latest album added first' },
  { value: 'plays', label: 'Plays', description: 'Most played first' },
  { value: 'albums', label: 'Albums', description: 'Most albums first' },
]
export const isGroupOrganizeMode = v => GROUP_ORGANIZE_OPTIONS.some(o => o.value === v)

// Names, most frequent first, then A–Z.
function byFrequency(names) {
  const counts = new Map()
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1)
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || collator.compare(a, b))
}

function latest(albums) {
  return albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
}

function newestCover(albums) {
  const withArt = albums.filter(a => a.image_url)
  if (!withArt.length) return null
  return withArt.reduce((best, a) => ((a.added_at ?? '') > (best.added_at ?? '') ? a : best)).image_url
}

function row(group, kind, shownIds, listenCounts, sub) {
  const matching = group.albums.filter(a => shownIds.has(a.service_id))
  if (!matching.length) return null
  return {
    key: group.key,
    name: group.name,
    kind,
    groupKind: group.kind,
    albums: group.albums,
    matching,
    total: group.albums.length,
    plays: matching.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0),
    latestAdded: latest(matching),
    cover: newestCover(group.albums),
    sub,
  }
}

/** Artist rows for the artists with albums in `shown`; `sub` = their labels. */
export function buildArtistRows(albums, shown, listenCounts = {}, aliases = {}) {
  const shownIds = new Set(shown.map(a => a.service_id))
  const labelsOf = new Map()
  for (const g of groupByLabel(albums, aliases)) {
    if (g.kind !== 'label') continue
    for (const a of g.albums) {
      if (!labelsOf.has(a.service_id)) labelsOf.set(a.service_id, [])
      labelsOf.get(a.service_id).push(g.name)
    }
  }
  return groupByArtist(albums)
    .map(g => row(g, 'artist', shownIds, listenCounts, byFrequency(g.albums.flatMap(a => labelsOf.get(a.service_id) ?? []))))
    .filter(Boolean)
}

/** Label rows for the labels with albums in `shown`; `sub` = their artists. */
export function buildLabelRows(albums, shown, listenCounts = {}, aliases = {}) {
  const shownIds = new Set(shown.map(a => a.service_id))
  return groupByLabel(albums, aliases)
    .map(g => row(g, 'label', shownIds, listenCounts, byFrequency(g.albums.flatMap(artistNames))))
    .filter(Boolean)
}

/** Rows for display: one untitled group [{ key: 'all', label: null, rows }], sorted by mode. */
export function organizeGroupRows(rows, mode) {
  const byName = (a, b) => collator.compare(a.name, b.name)
  let compare = byName
  if (mode === 'added') compare = (a, b) => b.latestAdded.localeCompare(a.latestAdded) || byName(a, b)
  else if (mode === 'plays') compare = (a, b) => b.plays - a.plays || byName(a, b)
  // Counts the albums that pass the filter, the same number the row shows.
  else if (mode === 'albums') compare = (a, b) => b.matching.length - a.matching.length || byName(a, b)
  return [{ key: 'all', label: null, rows: [...rows].sort(compare) }]
}

/**
 * How a row's strip of `count` small tiles fits in `width` px: `shown` tiles,
 * then a "+N" tile for the `more` that did not fit (#296). Width 0 (not
 * measured yet) shows them all.
 */
export function fitStrip(count, width, tile, gap) {
  if (!width) return { shown: count, more: 0 }
  const slots = Math.max(1, Math.floor((width + gap) / (tile + gap)))
  if (count <= slots) return { shown: count, more: 0 }
  return { shown: slots - 1, more: count - (slots - 1) }
}
