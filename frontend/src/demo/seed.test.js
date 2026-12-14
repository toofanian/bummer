import { describe, it, expect } from 'vitest'
import { createSeed } from './seed'
import { buildTagTree } from '../lib/tagTree'
import { normalizeLabel, splitLabels, isSelfReleased } from '../lib/labels'
import { groupByArtist } from '../lib/artists'
import { artistKey } from '../lib/libraryGroups'

const NOW = new Date('2026-12-14T12:00:00Z')

function depth(nodes) {
  if (!nodes.length) return 0
  return 1 + Math.max(...nodes.map(n => depth(n.children)))
}

describe('createSeed', () => {
  const seed = createSeed(NOW)
  const albumIds = new Set(seed.albums.map(a => a.service_id))

  it('is deterministic for the same clock', () => {
    expect(createSeed(NOW)).toEqual(seed)
  })

  it('has a realistic library spread over many artists and labels', () => {
    expect(seed.albums.length).toBeGreaterThanOrEqual(120)
    const artists = new Set(seed.albums.flatMap(a => a.artists.map(x => x.name)))
    const labels = new Set(seed.albums.map(a => a.label).filter(Boolean))
    expect(artists.size).toBeGreaterThanOrEqual(40)
    expect(labels.size).toBeGreaterThanOrEqual(12)
  })

  it('stores albums in the backend cache shape', () => {
    for (const a of seed.albums) {
      expect(a).toEqual(expect.objectContaining({
        service_id: expect.any(String),
        name: expect.any(String),
        artists: expect.any(Array),
        total_tracks: expect.any(Number),
      }))
      expect(a).toHaveProperty('release_date')
      expect(a).toHaveProperty('added_at')
      expect(a).toHaveProperty('label')
      expect(a).toHaveProperty('image_url')
      for (const artist of a.artists) {
        expect(artist).toEqual({ name: expect.any(String), id: expect.any(String) })
      }
    }
    expect(albumIds.size).toBe(seed.albums.length)
  })

  it('includes album edge cases', () => {
    const a = seed.albums
    expect(a.some(x => x.label === null)).toBe(true)
    expect(a.some(x => x.image_url === null)).toBe(true)
    expect(a.some(x => x.artists.length >= 4)).toBe(true)
    expect(a.some(x => x.name.length > 80)).toBe(true)
    expect(a.some(x => x.artists.some(r => r.name.length > 50))).toBe(true)
    expect(a.some(x => [...x.name].some(ch => ch.charCodeAt(0) > 127))).toBe(true)
    expect(a.some(x => x.total_tracks === 1)).toBe(true)
    expect(a.some(x => x.total_tracks >= 30)).toBe(true)
    expect(a.some(x => /^\d{4}$/.test(x.release_date))).toBe(true)
    const names = a.map(x => x.name)
    expect(new Set(names).size).toBeLessThan(names.length) // same title, different artists
  })

  it('includes messy label data for Labels v2 grouping', () => {
    const labels = seed.albums.map(a => a.label).filter(Boolean)
    const groups = new Map()
    for (const l of labels) {
      const { key } = normalizeLabel(l)
      if (!groups.has(key)) groups.set(key, new Set())
      groups.get(key).add(l)
    }
    expect([...groups.values()].some(raw => raw.size >= 3)).toBe(true) // spelling variants
    expect(labels.some(l => splitLabels(l).length >= 2)).toBe(true) // co-release
    expect(seed.albums.some(a => isSelfReleased(a))).toBe(true)
    const counts = new Map()
    for (const l of labels) counts.set(normalizeLabel(l).key, (counts.get(normalizeLabel(l).key) || 0) + 1)
    expect([...counts.values()].filter(n => n === 1).length).toBeGreaterThanOrEqual(2) // singletons
    expect(Object.keys(seed.labelAliases).length).toBeGreaterThan(0)
  })

  it('includes messy artist names for artist rename/merge (#228)', () => {
    const raw = seed.albums.flatMap(a => a.artists.map(x => x.name))
    const byKey = new Map()
    for (const n of raw) {
      const k = artistKey(n)
      if (!byKey.has(k)) byKey.set(k, new Set())
      byKey.get(k).add(n)
    }
    // Case/spacing variants that group on their own
    expect([...byKey.values()].some(v => v.size >= 3)).toBe(true)
    // Alter egos and side projects left for the user to merge
    for (const n of ['N. Kurt', 'Nadia Kurt & the Pressure Ensemble', 'Solveig Dis', 'Kenji Morita feat. Ines Okafor']) {
      expect(raw).toContain(n)
    }
    // A seeded merge, so Undo shows up straight away
    expect(raw).toContain('Arbour')
    expect(seed.artistAliases).toEqual({ arbour: 'Celeste Arbour' })
    const groups = groupByArtist(seed.albums, seed.artistAliases)
    const celeste = groups.find(g => g.name === 'Celeste Arbour')
    expect(celeste.aliasedFrom.map(s => s.rawKey)).toEqual(['arbour'])
  })

  it('nests folders at least six levels deep and includes empty folders', () => {
    const tree = buildTagTree(seed.tags)
    expect(depth(tree)).toBeGreaterThanOrEqual(6)
    const used = new Set(seed.collectionTags.map(r => r.tag_id))
    const parents = new Set(seed.tags.map(t => t.parent_tag_id).filter(Boolean))
    expect(seed.tags.some(t => !used.has(t.id) && !parents.has(t.id))).toBe(true)
    expect(seed.tags.some(t => t.name.length > 40)).toBe(true)
    for (const t of seed.tags) {
      if (t.parent_tag_id) expect(seed.tags.some(p => p.id === t.parent_tag_id)).toBe(true)
    }
  })

  it('has collections covering the edge cases', () => {
    const sizes = seed.collections.map(c => (seed.collectionAlbums[c.id] || []).length)
    expect(seed.collections.length).toBeGreaterThanOrEqual(20)
    expect(sizes).toContain(0)
    expect(sizes).toContain(1)
    expect(Math.max(...sizes)).toBeGreaterThanOrEqual(50)
    expect(seed.collections.some(c => c.name.length > 60)).toBe(true)
    expect(seed.collections.some(c => (c.description || '').length > 300)).toBe(true)

    const tagsPer = {}
    for (const r of seed.collectionTags) (tagsPer[r.collection_id] ||= []).push(r.tag_id)
    expect(Object.values(tagsPer).some(t => t.length >= 2)).toBe(true) // in two folders
    expect(seed.collections.some(c => !tagsPer[c.id])).toBe(true) // at the root
    for (const ids of Object.values(seed.collectionAlbums)) {
      for (const id of ids) expect(albumIds.has(id)).toBe(true)
    }
  })

  it('has 30 days of play history plus older plays, all for library albums', () => {
    const cutoff = NOW.getTime() - 30 * 86400000
    const recent = seed.playHistory.filter(p => new Date(p.played_at).getTime() >= cutoff)
    expect(recent.length).toBeGreaterThanOrEqual(40)
    expect(seed.playHistory.length).toBeGreaterThan(recent.length)
    for (const p of seed.playHistory) expect(albumIds.has(p.album_id)).toBe(true)
  })

  it('has library changes with added, removed and bounced albums', () => {
    const added = new Set(seed.libraryChanges.flatMap(c => c.added_ids))
    const removed = new Set(seed.libraryChanges.flatMap(c => c.removed_ids))
    expect(added.size).toBeGreaterThan(0)
    expect(removed.size).toBeGreaterThan(0)
    expect([...added].some(id => removed.has(id))).toBe(true)
    for (const id of removed) {
      if (!albumIds.has(id)) expect(seed.removedAlbums.some(a => a.service_id === id)).toBe(true)
    }
  })

  it('starts with a device list and something playing', () => {
    expect(seed.devices.length).toBeGreaterThanOrEqual(3)
    expect(seed.devices.some(d => d.restricted)).toBe(true)
    expect(albumIds.has(seed.playback.album_id)).toBe(true)
    expect(seed.playback.is_playing).toBe(true)
  })
})
