// Helpers shared by the grouped Library views (Labels, Artists): sorts,
// stats, random pick and sectioning. Pure functions only.

// Groups that are not a real label/artist sort after the real ones, in this order.
const SPECIAL_ORDER = { singletons: 1, self: 2, unknown: 3 }

export function artistNames(album) {
  return (album.artists ?? []).map(a => (typeof a === 'string' ? a : a?.name)).filter(Boolean)
}

export function plural(n, word) {
  return `${n} ${n === 1 ? word : `${word}s`}`
}

export function yearOf(album) {
  const m = /^(\d{4})/.exec(album.release_date ?? '')
  return m ? Number(m[1]) : null
}

export function playsOf(albums, listenCounts) {
  return albums.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0)
}

function latestAdded(albums) {
  return albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
}

function earliestYear(albums) {
  const years = albums.map(yearOf).filter(y => y != null)
  return years.length ? Math.min(...years) : Infinity
}

export const GROUP_SORTS = [
  { value: 'albums', label: 'Albums', title: 'Most albums' },
  { value: 'plays', label: 'Plays', title: 'Most played' },
  { value: 'recent', label: 'Recent', title: 'Recently added' },
  { value: 'az', label: 'A–Z', title: 'A–Z' },
  { value: 'era', label: 'Era', title: 'Oldest era' },
]

// Artists offers every sort but Era (#250).
export const ARTIST_SORTS = GROUP_SORTS.filter(s => s.value !== 'era')

// Sort real groups; special groups (singletons, self-released, unknown) stay last.
export function sortGroups(groups, sort = 'albums', listenCounts = {}) {
  const isSpecial = g => SPECIAL_ORDER[g.kind] != null
  const real = groups.filter(g => !isSpecial(g))
  const tail = groups.filter(isSpecial).sort((a, b) => SPECIAL_ORDER[a.kind] - SPECIAL_ORDER[b.kind])
  const byName = (a, b) => a.name.localeCompare(b.name)
  const byCount = (a, b) => b.albums.length - a.albums.length || byName(a, b)
  const cmp = {
    albums: byCount,
    plays: (a, b) => playsOf(b.albums, listenCounts) - playsOf(a.albums, listenCounts) || byCount(a, b),
    recent: (a, b) => latestAdded(b.albums).localeCompare(latestAdded(a.albums)) || byName(a, b),
    az: byName,
    era: (a, b) => earliestYear(a.albums) - earliestYear(b.albums) || byName(a, b),
  }[sort] ?? byCount
  return [...real.sort(cmp), ...tail]
}
