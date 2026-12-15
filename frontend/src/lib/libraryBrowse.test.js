import { describe, it, expect } from 'vitest'
import { buildArtistRows, buildLabelRows, organizeGroupRows, GROUP_ORGANIZE_OPTIONS } from './libraryBrowse'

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
  it('offers Name / Added / Plays', () => {
    expect(GROUP_ORGANIZE_OPTIONS.map(o => o.value)).toEqual(['name', 'added', 'plays'])
  })
  it('groups by first letter', () => {
    expect(organizeGroupRows(rows, 'name').map(g => [g.label, g.rows.map(r => r.name)])).toEqual([['A', ['Agnes']], ['B', ['Basalt']]])
  })
  it('groups by month of the latest add', () => {
    expect(organizeGroupRows(rows, 'added').map(g => g.label)).toEqual(['March 2026', 'February 2026'])
  })
  it('groups by plays, most played first', () => {
    const g = organizeGroupRows(rows, 'plays')
    expect(g.map(x => x.label)).toEqual(['1–4 plays'])
    expect(g[0].rows.map(r => r.name)).toEqual(['Agnes', 'Basalt'])
  })
})
