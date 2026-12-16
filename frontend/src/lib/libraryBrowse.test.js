import { describe, it, expect } from 'vitest'
import { buildArtistRows, buildLabelRows, organizeGroupRows, GROUP_ORGANIZE_OPTIONS, fitStrip } from './libraryBrowse'

const al = (id, artists, label, added = '2026-01-01') => ({ service_id: id, name: id, artists, label, added_at: added, image_url: `img-${id}` })
const albums = [
  al('a1', ['Agnes'], 'Hinterland Records', '2026-03-01'),
  al('a2', ['Agnes'], 'Copperleaf', '2026-01-01'),
  al('a3', ['Basalt'], 'Hinterland', '2026-02-01'),
  al('a4', ['Basalt', 'Agnes'], 'Copperleaf', '2025-12-01'),
]
const plays = { a1: 3, a3: 1 }

describe('buildArtistRows', () => {
  it('lists artists with totals, plays and their labels', () => {
    const rows = buildArtistRows(albums, albums, plays)
    const agnes = rows.find(r => r.name === 'Agnes')
    expect(agnes).toMatchObject({ kind: 'artist', total: 3, plays: 3, latestAdded: '2026-03-01' })
    expect(agnes.matching).toHaveLength(3)
    expect(agnes.sub).toEqual(['Copperleaf', 'Hinterland Records'])
  })
  it('keeps only artists with albums matching the filter', () => {
    const rows = buildArtistRows(albums, [albums[2]], plays)
    expect(rows.map(r => r.name)).toEqual(['Basalt'])
    expect(rows[0]).toMatchObject({ total: 2, plays: 1 })
    expect(rows[0].matching).toHaveLength(1)
  })
})

describe('buildLabelRows', () => {
  it('lists labels with their artists, cover and counts', () => {
    const rows = buildLabelRows(albums, albums, plays)
    const hint = rows.find(r => r.key === 'hinterland')
    expect(hint).toMatchObject({ kind: 'label', total: 2, plays: 4 })
    expect(hint.sub).toEqual(['Agnes', 'Basalt'])
    expect(hint.cover).toBe('img-a1')
  })
})

describe('organizeGroupRows', () => {
  const rows = buildArtistRows(albums, albums, plays)
  const names = groups => groups[0].rows.map(r => r.name)
  it('offers None / Added / Plays / Albums (no Name)', () => {
    expect(GROUP_ORGANIZE_OPTIONS.map(o => o.value)).toEqual(['none', 'added', 'plays', 'albums'])
    expect(GROUP_ORGANIZE_OPTIONS.find(o => o.value === 'albums')).toMatchObject({ label: 'Albums', description: 'Most albums first' })
  })
  it('none: one untitled group, A–Z by name', () => {
    const g = organizeGroupRows(rows, 'none')
    expect(g).toHaveLength(1)
    expect(g[0].label).toBeNull()
    expect(names(g)).toEqual(['Agnes', 'Basalt'])
  })
  it('added: latest album added first, no groups', () => {
    const g = organizeGroupRows(rows, 'added')
    expect(g).toHaveLength(1)
    expect(names(g)).toEqual(['Agnes', 'Basalt'])
  })
  it('plays: most played first, no groups', () => {
    const g = organizeGroupRows([...rows].reverse(), 'plays')
    expect(g).toHaveLength(1)
    expect(names(g)).toEqual(['Agnes', 'Basalt'])
  })
  it('albums: most albums first, ties A–Z, no groups', () => {
    const g = organizeGroupRows([...rows].reverse(), 'albums')
    expect(g).toHaveLength(1)
    expect(names(g)).toEqual(['Agnes', 'Basalt'])
    const tied = buildLabelRows(albums, albums, plays)
    expect(organizeGroupRows([...tied].reverse(), 'albums')[0].rows.map(r => r.name)).toEqual(['Copperleaf', 'Hinterland Records'])
  })
  it('albums: counts only the albums that match the filter', () => {
    // Filtered to a3 + a4: Basalt has 2 matching, Agnes 1 (of 3).
    const filtered = buildArtistRows(albums, [albums[2], albums[3]], plays)
    expect(names(organizeGroupRows(filtered, 'albums'))).toEqual(['Basalt', 'Agnes'])
  })
})

describe('fitStrip', () => {
  // 32px tiles, 3px gap: 100px fits 2 tiles, 136px fits 3.
  it('shows every tile when they all fit', () => {
    expect(fitStrip(2, 100, 32, 3)).toEqual({ shown: 2, more: 0 })
    expect(fitStrip(3, 136, 32, 3)).toEqual({ shown: 3, more: 0 })
  })
  it('ends with a +N tile in the last slot when they do not', () => {
    expect(fitStrip(3, 100, 32, 3)).toEqual({ shown: 1, more: 2 })
    expect(fitStrip(10, 136, 32, 3)).toEqual({ shown: 2, more: 8 })
  })
  it('shows every tile before the width is known', () => {
    expect(fitStrip(10, 0, 32, 3)).toEqual({ shown: 10, more: 0 })
  })
  it('keeps the +N tile even when only one slot fits', () => {
    expect(fitStrip(4, 32, 32, 3)).toEqual({ shown: 0, more: 4 })
  })
})
