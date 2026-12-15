// "Organize by" for the Library album list (#263): each mode both groups and
// sorts. The order inside a group is fixed per mode (no direction toggle).
// Pure functions only.

import { artistNames, yearOf } from './libraryGroups'

export const ORGANIZE_OPTIONS = [
  { value: 'none', label: 'None', description: 'One list, newest added first' },
  { value: 'added', label: 'Added', description: 'Grouped by month added' },
  { value: 'artist', label: 'Artist', description: 'Grouped A–Z by artist' },
  { value: 'title', label: 'Title', description: 'Grouped A–Z by title' },
  { value: 'year', label: 'Year', description: 'Grouped by decade released' },
  { value: 'plays', label: 'Plays', description: 'Grouped by how often you play them' },
]

export const isOrganizeMode = v => ORGANIZE_OPTIONS.some(o => o.value === v)

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']

export const PLAY_BUCKETS = [
  { key: '20', min: 20, label: '20+ plays' },
  { key: '10', min: 10, label: '10–19 plays' },
  { key: '5', min: 5, label: '5–9 plays' },
  { key: '1', min: 1, label: '1–4 plays' },
  { key: '0', min: 0, label: 'Not played' },
]

export const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

const byAddedDesc = (a, b) => (b.added_at ?? '').localeCompare(a.added_at ?? '')

export function decadeOf(album) {
  const y = yearOf(album)
  return y == null ? null : Math.floor(y / 10) * 10
}

export function formatAddedShort(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${String(d.getUTCFullYear()).slice(2)}`
}

// The column the current mode sorts on, shown in amber.
export function activeColumnFor(mode) {
  if (mode === 'none' || mode === 'added') return 'added'
  if (mode === 'year') return 'year'
  if (mode === 'plays') return 'plays'
  return null
}

// First letter A–Z (accents folded), or '#' for anything else.
export function letterOf(text) {
  const ch = (text ?? '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toUpperCase()
  return ch >= 'A' && ch <= 'Z' ? ch : '#'
}

function firstArtist(album) {
  return artistNames(album)[0] ?? ''
}

// Group already-sorted albums by key, keeping first-seen order of groups.
function groupInOrder(sorted, keyOf) {
  const groups = new Map()
  for (const album of sorted) {
    const key = keyOf(album)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(album)
  }
  return groups
}

function letterGroups(albums, textOf, tieBreak) {
  const sorted = [...albums].sort((a, b) => collator.compare(textOf(a), textOf(b)) || tieBreak(a, b))
  const groups = groupInOrder(sorted, a => letterOf(textOf(a)))
  const keys = [...groups.keys()].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b))
  return keys.map(key => ({ key, label: key, albums: groups.get(key) }))
}

/**
 * Albums organized for display: [{ key, label, albums, decade? }].
 * Mode 'none' gives one group with a null label.
 */
export function organizeAlbums(albums, mode, listenCounts = {}) {
  const counts = listenCounts ?? {}
  switch (mode) {
    case 'added': {
      const sorted = [...albums].sort(byAddedDesc)
      const groups = groupInOrder(sorted, a => (a.added_at ?? '').slice(0, 7) || 'unknown')
      return [...groups.entries()].map(([key, list]) => {
        if (key === 'unknown') return { key, label: 'Unknown date', albums: list }
        const [y, m] = key.split('-').map(Number)
        return { key, label: `${MONTHS[m - 1]} ${y}`, albums: list }
      })
    }
    case 'artist':
      return letterGroups(albums, firstArtist,
        (a, b) => (a.release_date ?? '').localeCompare(b.release_date ?? '') || collator.compare(a.name, b.name))
    case 'title':
      return letterGroups(albums, a => a.name ?? '', (a, b) => collator.compare(firstArtist(a), firstArtist(b)))
    case 'year': {
      const sorted = [...albums].sort((a, b) =>
        (b.release_date ?? '').localeCompare(a.release_date ?? '') || collator.compare(a.name, b.name))
      const groups = groupInOrder(sorted, a => decadeOf(a) ?? 'unknown')
      const keys = [...groups.keys()].sort((a, b) =>
        (a === 'unknown') - (b === 'unknown') || (b === 'unknown' ? 0 : b - a))
      return keys.map(k => k === 'unknown'
        ? { key: 'unknown', label: 'Unknown year', albums: groups.get(k) }
        : { key: String(k), label: `${k}s`, decade: k, albums: groups.get(k) })
    }
    case 'plays': {
      const plays = a => counts[a.service_id] || 0
      const sorted = [...albums].sort((a, b) => plays(b) - plays(a) || collator.compare(a.name, b.name))
      const groups = groupInOrder(sorted, a => PLAY_BUCKETS.find(b => plays(a) >= b.min).key)
      return PLAY_BUCKETS.filter(b => groups.has(b.key)).map(b => ({ key: b.key, label: b.label, albums: groups.get(b.key) }))
    }
    default:
      return [{ key: 'all', label: null, albums: [...albums].sort(byAddedDesc) }]
  }
}
