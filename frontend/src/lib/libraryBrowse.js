// Artists and Labels tabs of the Library (#263). Each row is an artist or a
// label with the albums that pass the current filter ("matching") out of all
// of theirs ("total"), so a filter on albums carries over to artists and
// labels. Pure functions only.

import { groupByArtist } from './artists'
import { groupByLabel } from './labels'
import { artistNames } from './libraryGroups'
import { MONTHS, PLAY_BUCKETS, collator, letterOf } from './organize'

export const GROUP_ORGANIZE_OPTIONS = [
  { value: 'name', label: 'Name', description: 'Grouped A–Z by name' },
  { value: 'added', label: 'Added', description: 'Grouped by month of the latest album added' },
  { value: 'plays', label: 'Plays', description: 'Grouped by how often you play them' },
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

/** Rows organized for display: [{ key, label, rows }]. */
export function organizeGroupRows(rows, mode) {
  const byName = (a, b) => collator.compare(a.name, b.name)
  const bucket = (sorted, keyOf) => {
    const map = new Map()
    for (const r of sorted) {
      const k = keyOf(r)
      if (!map.has(k)) map.set(k, [])
      map.get(k).push(r)
    }
    return map
  }
  if (mode === 'added') {
    const sorted = [...rows].sort((a, b) => b.latestAdded.localeCompare(a.latestAdded) || byName(a, b))
    return [...bucket(sorted, r => r.latestAdded.slice(0, 7) || 'unknown').entries()].map(([key, list]) => {
      if (key === 'unknown') return { key, label: 'Unknown date', rows: list }
      const [y, m] = key.split('-').map(Number)
      return { key, label: `${MONTHS[m - 1]} ${y}`, rows: list }
    })
  }
  if (mode === 'plays') {
    const sorted = [...rows].sort((a, b) => b.plays - a.plays || byName(a, b))
    const map = bucket(sorted, r => PLAY_BUCKETS.find(b => r.plays >= b.min).key)
    return PLAY_BUCKETS.filter(b => map.has(b.key)).map(b => ({ key: b.key, label: b.label, rows: map.get(b.key) }))
  }
  const sorted = [...rows].sort(byName)
  const map = bucket(sorted, r => letterOf(r.name))
  const keys = [...map.keys()].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b))
  return keys.map(key => ({ key, label: key, rows: map.get(key) }))
}
