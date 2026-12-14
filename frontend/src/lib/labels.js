// Record-label grouping for the Library "Labels" sub-view (Labels v2, #210).
// Pure functions only; see docs/specs/2026-12-14-labels-v2-design.md.

export const UNKNOWN_LABEL = 'Unknown'
export const SELF_RELEASED_LABEL = 'Self-released'
export const SINGLETONS_LABEL = 'Singletons'

const SPECIAL_ORDER = { singletons: 1, self: 2, unknown: 3 }

// Trailing corporate/format suffixes stripped from label names.
const SUFFIX_RE = /[\s,]+(records|recordings|music|entertainment|ltd\.?|llc\.?|inc\.?|co\.)$/i
const YEAR_RE = /\s+(19|20)\d{2}$/
const REGION_RE = /\s*\([A-Za-z]{2,3}\)$/
const BARE_SUFFIX_RE = /^(records|recordings|music|entertainment|ltd\.?|llc\.?|inc\.?|co\.?)$/i

// Names that contain " & " but are one label, not a co-release.
const AMPERSAND_ALLOWLIST = new Set(['mom & pop', 'death & taxes', 'warp & weft'])

const SPLIT_RE = /\s+\/\s+|\s+&\s+|,\s+|\s+x\s+|\s*;\s*/

function collapse(s) {
  return typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : ''
}

export function normalizeLabel(raw) {
  let name = collapse(raw)
  for (;;) {
    let next = name
    for (const re of [REGION_RE, YEAR_RE, SUFFIX_RE]) next = next.replace(re, '')
    next = next.trim()
    if (!next || next === name) break
    name = next
  }
  return { key: name.toLowerCase(), name }
}

export function splitLabels(raw) {
  const whole = collapse(raw)
  if (!whole) return []
  if (AMPERSAND_ALLOWLIST.has(normalizeLabel(whole).key)) return [whole]
  const parts = whole.split(SPLIT_RE).map(p => p.trim())
  if (parts.length < 2) return [whole]
  if (parts.some(p => p.length < 2 || BARE_SUFFIX_RE.test(p))) return [whole]
  return parts
}

function artistNames(album) {
  return (album.artists ?? []).map(a => (typeof a === 'string' ? a : a?.name)).filter(Boolean)
}

function copyrightText(album) {
  const c = album.copyright ?? album.copyrights
  if (!c) return ''
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.map(x => (typeof x === 'string' ? x : x?.text ?? '')).join(' ')
  return ''
}

function artistKeys(album) {
  return new Set(artistNames(album).map(n => normalizeLabel(n).key).filter(Boolean))
}

export function isSelfReleased(album) {
  const keys = artistKeys(album)
  const parts = splitLabels(album.label)
  if (parts.length === 0) {
    const text = copyrightText(album).toLowerCase()
    return !!text && artistNames(album).some(n => text.includes(n.toLowerCase()))
  }
  return parts.some(p => keys.has(normalizeLabel(p).key))
}

function resolveAlias(key, aliases) {
  const seen = new Set([key])
  let current = key
  let canonical = null
  while (aliases[current] != null) {
    const target = normalizeLabel(aliases[current])
    canonical = collapse(aliases[current])
    if (seen.has(target.key)) break
    seen.add(target.key)
    current = target.key
  }
  return { key: current, canonical }
}

function mostCommon(counts) {
  let best = null
  let bestN = -1
  for (const [name, n] of Object.entries(counts)) {
    if (n > bestN) { best = name; bestN = n }
  }
  return best
}

function addAlbum(group, album) {
  if (!group.ids.has(album.service_id)) {
    group.ids.add(album.service_id)
    group.albums.push(album)
  }
}

// Group albums by cleaned record label. Returns
// [{ key, name, kind: 'label'|'singletons'|'self'|'unknown', albums, aliasedFrom }]
// sorted A–Z with Singletons, Self-released, Unknown at the end.
export function groupByLabel(albums, aliases = {}, { singletons = false } = {}) {
  aliases = aliases || {}
  const groups = new Map()
  const sources = new Map() // raw key → { counts }
  const special = {
    self: { key: '__self', name: SELF_RELEASED_LABEL, kind: 'self', albums: [], ids: new Set() },
    unknown: { key: '__unknown', name: UNKNOWN_LABEL, kind: 'unknown', albums: [], ids: new Set() },
  }

  for (const album of albums) {
    const parts = splitLabels(album.label)
    if (parts.length === 0) {
      addAlbum(isSelfReleased(album) ? special.self : special.unknown, album)
      continue
    }
    const keys = artistKeys(album)
    for (const part of parts) {
      const { key: rawKey } = normalizeLabel(part)
      if (keys.has(rawKey)) {
        addAlbum(special.self, album)
        continue
      }
      const { key, canonical } = resolveAlias(rawKey, aliases)
      let group = groups.get(key)
      if (!group) {
        group = { key, kind: 'label', albums: [], ids: new Set(), counts: {}, canonical: null, from: new Set() }
        groups.set(key, group)
      }
      const spelling = collapse(part)
      group.counts[spelling] = (group.counts[spelling] ?? 0) + 1
      if (canonical) {
        group.canonical = canonical
        group.from.add(rawKey)
      }
      if (!sources.has(rawKey)) sources.set(rawKey, {})
      const src = sources.get(rawKey)
      src[spelling] = (src[spelling] ?? 0) + 1
      addAlbum(group, album)
    }
  }

  let labelGroups = [...groups.values()].map(g => ({
    key: g.key,
    name: g.canonical ?? mostCommon(g.counts),
    kind: 'label',
    albums: g.albums,
    aliasedFrom: [...g.from].map(rawKey => ({ rawKey, name: mostCommon(sources.get(rawKey)) })),
  }))
  labelGroups.sort((a, b) => a.name.localeCompare(b.name))

  const tail = []
  if (singletons) {
    const singles = labelGroups.filter(g => g.albums.length === 1)
    labelGroups = labelGroups.filter(g => g.albums.length !== 1)
    if (singles.length) {
      const seen = new Set()
      const singleAlbums = []
      for (const g of singles) {
        for (const a of g.albums) {
          if (!seen.has(a.service_id)) { seen.add(a.service_id); singleAlbums.push(a) }
        }
      }
      tail.push({ key: '__singletons', name: SINGLETONS_LABEL, kind: 'singletons', albums: singleAlbums, aliasedFrom: [] })
    }
  }
  for (const s of [special.self, special.unknown]) {
    if (s.albums.length) tail.push({ key: s.key, name: s.name, kind: s.kind, albums: s.albums, aliasedFrom: [] })
  }
  return [...labelGroups, ...tail]
}

function yearOf(album) {
  const m = /^(\d{4})/.exec(album.release_date ?? '')
  return m ? Number(m[1]) : null
}

function playsOf(albums, listenCounts) {
  return albums.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0)
}

function latestAdded(albums) {
  return albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
}

function earliestYear(albums) {
  const years = albums.map(yearOf).filter(y => y != null)
  return years.length ? Math.min(...years) : Infinity
}

export const LABEL_SORTS = [
  { value: 'albums', label: 'Most albums' },
  { value: 'plays', label: 'Most played' },
  { value: 'recent', label: 'Recently added' },
  { value: 'az', label: 'A–Z' },
  { value: 'era', label: 'Oldest era' },
]

// Sort real label groups; Singletons / Self-released / Unknown stay last in order.
export function sortLabelGroups(groups, sort = 'albums', listenCounts = {}) {
  const real = groups.filter(g => g.kind === 'label')
  const tail = groups
    .filter(g => g.kind !== 'label')
    .sort((a, b) => SPECIAL_ORDER[a.kind] - SPECIAL_ORDER[b.kind])
  const byName = (a, b) => a.name.localeCompare(b.name)
  const cmp = {
    albums: (a, b) => b.albums.length - a.albums.length || byName(a, b),
    plays: (a, b) => playsOf(b.albums, listenCounts) - playsOf(a.albums, listenCounts)
      || b.albums.length - a.albums.length || byName(a, b),
    recent: (a, b) => latestAdded(b.albums).localeCompare(latestAdded(a.albums)) || byName(a, b),
    az: byName,
    era: (a, b) => earliestYear(a.albums) - earliestYear(b.albums) || byName(a, b),
  }[sort] ?? ((a, b) => b.albums.length - a.albums.length || byName(a, b))
  return [...real.sort(cmp), ...tail]
}

export function labelStats(group, listenCounts = {}) {
  const albums = group.albums ?? []
  const years = albums.map(yearOf).filter(y => y != null)
  const perArtist = new Map()
  for (const a of albums) {
    const plays = (listenCounts ?? {})[a.service_id] || 0
    for (const name of new Set(artistNames(a))) {
      const s = perArtist.get(name) ?? { albums: 0, plays: 0 }
      s.albums += 1
      s.plays += plays
      perArtist.set(name, s)
    }
  }
  let topArtist = null
  let best = null
  for (const [name, s] of perArtist) {
    if (
      !best ||
      s.albums > best.albums ||
      (s.albums === best.albums && s.plays > best.plays) ||
      (s.albums === best.albums && s.plays === best.plays && name.localeCompare(topArtist) < 0)
    ) {
      topArtist = name
      best = s
    }
  }
  return {
    albums: albums.length,
    artists: perArtist.size,
    eraStart: years.length ? Math.min(...years) : null,
    eraEnd: years.length ? Math.max(...years) : null,
    plays: playsOf(albums, listenCounts),
    topArtist,
  }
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
