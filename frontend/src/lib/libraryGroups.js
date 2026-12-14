// Helpers shared by the grouped Library views (Labels, Artists): sorts,
// stats, random pick and sectioning. Pure functions only.

// Groups that are not a real label/artist sort after the real ones, in this order.
const SPECIAL_ORDER = { singletons: 1, self: 2, unknown: 3 }

export function artistNames(album) {
  return (album.artists ?? []).map(a => (typeof a === 'string' ? a : a?.name)).filter(Boolean)
}

// --- Artist identity (#228) ---
// Artists group by a normalized key (trimmed, whitespace collapsed, Unicode
// NFC, lower-case), so "Bon Iver" and "bon  iver" are one artist. Per-user
// aliases map a source key to a target display name (rename or merge).

export function collapseName(s) {
  return typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/g, ' ') : ''
}

export function artistKey(name) {
  return collapseName(name).toLowerCase()
}

// Follow aliases from a raw key; stops on cycles. canonical is the display
// name of the last alias followed, or null when none applied.
export function resolveArtistAlias(rawKey, aliases) {
  const seen = new Set([rawKey])
  let key = rawKey
  let canonical = null
  while (aliases?.[key] != null) {
    canonical = collapseName(aliases[key])
    const next = artistKey(aliases[key])
    if (seen.has(next)) {
      key = next
      break
    }
    seen.add(next)
    key = next
  }
  return { key, canonical }
}

export function mostCommon(counts) {
  let best = null
  let bestN = -1
  for (const [name, n] of Object.entries(counts)) {
    if (n > bestN) { best = name; bestN = n }
  }
  return best
}

// Display names of an album's artists keyed by resolved group:
// Map(key → { rawKey, spelling, canonical }), one entry per group.
export function albumArtistGroups(album, aliases) {
  const out = new Map()
  for (const raw of artistNames(album)) {
    const spelling = collapseName(raw)
    const rawKey = spelling.toLowerCase()
    if (!rawKey) continue
    const { key, canonical } = resolveArtistAlias(rawKey, aliases)
    if (!out.has(key)) out.set(key, { rawKey, spelling, canonical })
  }
  return out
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
  { value: 'albums', label: 'Most albums' },
  { value: 'plays', label: 'Most played' },
  { value: 'recent', label: 'Recently added' },
  { value: 'az', label: 'A–Z' },
  { value: 'era', label: 'Oldest era' },
]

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

// Sections keyed by primary artist (through artist aliases), most albums first.
export function groupAlbumsByArtist(albums, aliases = {}) {
  const map = new Map()
  for (const a of albums) {
    const [first] = albumArtistGroups(a, aliases)
    const [key, info] = first ?? ['', { spelling: 'Unknown artist', canonical: null }]
    if (!map.has(key)) map.set(key, { albums: [], counts: {}, canonical: null })
    const s = map.get(key)
    s.albums.push(a)
    s.counts[info.spelling] = (s.counts[info.spelling] ?? 0) + 1
    if (info.canonical) s.canonical = info.canonical
  }
  return [...map.values()]
    .map(s => ({ name: s.canonical ?? mostCommon(s.counts), albums: s.albums }))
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
