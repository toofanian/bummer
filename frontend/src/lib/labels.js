// Record-label grouping for the Library "Labels" sub-view (Labels v2, #210).
// Pure functions only; see docs/specs/2026-12-14-labels-v2-design.md.

import {
  GROUP_SORTS,
  sortGroups,
  artistNames,
} from './libraryGroups'

export const UNKNOWN_LABEL = 'Unknown'
export const SELF_RELEASED_LABEL = 'Self-released'
export const SINGLETONS_LABEL = 'Singletons'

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

// Label and artist names repeat across a library, and every library change
// re-groups all of it (#496): each spelling is normalized and split once.
// Bounded so a long session can't grow it without limit.
const CACHE_MAX = 20000
const normalized = new Map()
const split = new Map()
function remember(cache, key, value) {
  if (cache.size >= CACHE_MAX) cache.clear()
  cache.set(key, value)
  return value
}

export function normalizeLabel(raw) {
  const hit = normalized.get(raw)
  if (hit) return hit
  return remember(normalized, raw, normalizeUncached(raw))
}

function normalizeUncached(raw) {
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
  const hit = split.get(raw) ?? remember(split, raw, splitUncached(raw))
  return [...hit]
}

function splitUncached(raw) {
  const whole = collapse(raw)
  if (!whole) return []
  if (AMPERSAND_ALLOWLIST.has(normalizeLabel(whole).key)) return [whole]
  const parts = whole.split(SPLIT_RE).map(p => p.trim())
  if (parts.length < 2) return [whole]
  if (parts.some(p => p.length < 2 || BARE_SUFFIX_RE.test(p))) return [whole]
  return parts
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
// The same library is grouped by several screens at once (Labels and Artists
// tabs, label logos), and again after each change (#496): a list already
// grouped with the same aliases is answered from memory. Callers get their
// own array; the groups in it are shared and read-only.
const grouped = new WeakMap() // albums -> [{ aliases, singletons, result }]

export function groupByLabel(albums, aliases = {}, { singletons = false } = {}) {
  if (!Array.isArray(albums)) return groupByLabelUncached(albums, aliases, { singletons })
  let seen = grouped.get(albums)
  if (!seen) grouped.set(albums, (seen = []))
  let hit = seen.find(e => e.aliases === aliases && e.singletons === singletons)
  if (!hit) {
    hit = { aliases, singletons, result: groupByLabelUncached(albums, aliases, { singletons }) }
    seen.push(hit)
    if (seen.length > 4) seen.shift()
  }
  return [...hit.result]
}

function groupByLabelUncached(albums, aliases = {}, { singletons = false } = {}) {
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

export const LABEL_SORTS = GROUP_SORTS

// Sort real label groups; Singletons / Self-released / Unknown stay last in order.
export const sortLabelGroups = sortGroups
