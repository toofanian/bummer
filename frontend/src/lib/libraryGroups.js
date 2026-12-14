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

export function eraOf(albums) {
  const years = albums.map(yearOf).filter(y => y != null)
  return {
    eraStart: years.length ? Math.min(...years) : null,
    eraEnd: years.length ? Math.max(...years) : null,
  }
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

export function formatEra(start, end) {
  if (start == null) return ''
  return start === end ? String(start) : `${start}–${end}`
}

// Random album, weighted toward less-played ones (weight 1 / (1 + plays)).
export function pickRandomAlbum(albums, listenCounts = {}, rand = Math.random) {
  if (!albums?.length) return null
  const weights = albums.map(a => 1 / (1 + ((listenCounts ?? {})[a.service_id] || 0)))
  const total = weights.reduce((s, w) => s + w, 0)
  let r = rand() * total
  for (let i = 0; i < albums.length; i++) {
    r -= weights[i]
    if (r < 0) return albums[i]
  }
  return albums[albums.length - 1]
}

// Sections keyed by primary artist, most albums first.
export function groupAlbumsByArtist(albums) {
  const map = new Map()
  for (const a of albums) {
    const name = artistNames(a)[0] ?? 'Unknown artist'
    if (!map.has(name)) map.set(name, [])
    map.get(name).push(a)
  }
  return [...map.entries()]
    .map(([name, albums]) => ({ name, albums }))
    .sort((a, b) => b.albums.length - a.albums.length || a.name.localeCompare(b.name))
}

// Sections keyed by release year, oldest first, unknown year last.
export function groupAlbumsByYear(albums) {
  const map = new Map()
  for (const a of albums) {
    const y = yearOf(a)
    const key = y == null ? 'Unknown year' : String(y)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(a)
  }
  return [...map.entries()]
    .map(([year, albums]) => ({ year, albums }))
    .sort((a, b) => {
      if (a.year === 'Unknown year') return 1
      if (b.year === 'Unknown year') return -1
      return Number(a.year) - Number(b.year)
    })
}
