// "Organize by" for the Library album list (#263). Each mode sorts one flat
// list (no group dividers). The order is fixed per mode (no direction toggle).
// Pure functions only.

import { artistNames, yearOf } from './libraryGroups'

export const ORGANIZE_OPTIONS = [
  { value: 'none', label: 'None', description: 'A–Z by title' },
  { value: 'added', label: 'Added', description: 'Newest added first' },
  { value: 'artist', label: 'Artist', description: 'A–Z by artist' },
  { value: 'year', label: 'Year', description: 'Newest release first' },
  { value: 'plays', label: 'Plays', description: 'Most played first' },
]

export const isOrganizeMode = v => ORGANIZE_OPTIONS.some(o => o.value === v)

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
  // Same format as the album, artist and label pages.
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

// The column the current mode sorts on, shown in amber.
export function activeColumnFor(mode) {
  if (mode === 'added') return 'added'
  if (mode === 'year') return 'year'
  if (mode === 'plays') return 'plays'
  return null
}

function firstArtist(album) {
  return artistNames(album)[0] ?? ''
}

/**
 * Albums organized for display: one untitled group, [{ key: 'all', label: null, albums }],
 * sorted by the mode.
 */
export function organizeAlbums(albums, mode, listenCounts = {}) {
  const counts = listenCounts ?? {}
  const byTitle = (a, b) => collator.compare(a.name ?? '', b.name ?? '') || collator.compare(firstArtist(a), firstArtist(b))
  let compare
  switch (mode) {
    case 'added':
      compare = byAddedDesc
      break
    case 'artist':
      compare = (a, b) => collator.compare(firstArtist(a), firstArtist(b))
        || (a.release_date ?? '').localeCompare(b.release_date ?? '') || byTitle(a, b)
      break
    case 'year':
      compare = (a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? '') || byTitle(a, b)
      break
    case 'plays': {
      const plays = a => counts[a.service_id] || 0
      compare = (a, b) => plays(b) - plays(a) || byTitle(a, b)
      break
    }
    default:
      compare = byTitle
  }
  return [{ key: 'all', label: null, albums: [...albums].sort(compare) }]
}
