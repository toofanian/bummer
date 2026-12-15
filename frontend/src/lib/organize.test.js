import { describe, it, expect } from 'vitest'
import {
  ORGANIZE_OPTIONS,
  organizeAlbums,
  formatAddedShort,
  decadeOf,
  activeColumnFor,
} from './organize'

const album = (id, over = {}) => ({
  service_id: id,
  name: id,
  artists: ['Someone'],
  release_date: '2020-01-01',
  added_at: '2026-01-01T00:00:00Z',
  ...over,
})

describe('ORGANIZE_OPTIONS', () => {
  it('lists None, Added, Artist, Title, Year and Plays in that order', () => {
    expect(ORGANIZE_OPTIONS.map(o => o.value)).toEqual(['none', 'added', 'artist', 'title', 'year', 'plays'])
    expect(ORGANIZE_OPTIONS.map(o => o.label)).toEqual(['None', 'Added', 'Artist', 'Title', 'Year', 'Plays'])
  })
})

describe('organizeAlbums', () => {
  it('none: one untitled group, newest added first', () => {
    const groups = organizeAlbums([
      album('a', { added_at: '2026-01-01T00:00:00Z' }),
      album('b', { added_at: '2026-03-01T00:00:00Z' }),
      album('c', { added_at: '2026-02-01T00:00:00Z' }),
    ], 'none')
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBeNull()
    expect(groups[0].albums.map(a => a.service_id)).toEqual(['b', 'c', 'a'])
  })

  it('added: one group per month added, newest month and album first', () => {
    const groups = organizeAlbums([
      album('a', { added_at: '2026-11-03T00:00:00Z' }),
      album('b', { added_at: '2026-12-14T00:00:00Z' }),
      album('c', { added_at: '2026-12-02T00:00:00Z' }),
    ], 'added')
    expect(groups.map(g => g.label)).toEqual(['December 2026', 'November 2026'])
    expect(groups[0].albums.map(a => a.service_id)).toEqual(['b', 'c'])
  })

  it('artist: letter groups A–Z, each artist by oldest release first, others under # at the end', () => {
    const groups = organizeAlbums([
      album('z2', { artists: ['Zed'], release_date: '2019' }),
      album('z1', { artists: ['Zed'], release_date: '2001' }),
      album('a1', { artists: ['Ábba'] }),
      album('n1', { artists: ['99 Names'] }),
      album('b1', { artists: ['beta'] }),
    ], 'artist')
    expect(groups.map(g => g.label)).toEqual(['A', 'B', 'Z', '#'])
    expect(groups[2].albums.map(a => a.service_id)).toEqual(['z1', 'z2'])
  })

  it('title: letter groups A–Z by album title', () => {
    const groups = organizeAlbums([
      album('x', { name: 'Quarry' }),
      album('y', { name: 'anatolia' }),
      album('z', { name: 'Aurora' }),
    ], 'title')
    expect(groups.map(g => g.label)).toEqual(['A', 'Q'])
    expect(groups[0].albums.map(a => a.name)).toEqual(['anatolia', 'Aurora'])
  })

  it('year: decade groups, newest first, unknown years last', () => {
    const groups = organizeAlbums([
      album('a', { release_date: '1979-05-01' }),
      album('b', { release_date: '2023' }),
      album('c', { release_date: '2020-02' }),
      album('d', { release_date: null }),
    ], 'year')
    expect(groups.map(g => g.key)).toEqual(['2020', '1970', 'unknown'])
    expect(groups[0].decade).toBe(2020)
    expect(groups[0].albums.map(a => a.service_id)).toEqual(['b', 'c'])
    expect(groups[2].label).toBe('Unknown year')
  })

  it('plays: buckets from most played down to not played', () => {
    const counts = { a: 25, b: 12, c: 3, d: 0, e: 7, f: 14 }
    const groups = organizeAlbums(['a', 'b', 'c', 'd', 'e', 'f'].map(id => album(id)), 'plays', counts)
    expect(groups.map(g => g.label)).toEqual(['20+ plays', '10–19 plays', '5–9 plays', '1–4 plays', 'Not played'])
    expect(groups[1].albums.map(a => a.service_id)).toEqual(['f', 'b'])
  })

  it('falls back to none for an unknown mode', () => {
    expect(organizeAlbums([album('a')], 'bogus')[0].label).toBeNull()
  })
})

describe('decadeOf', () => {
  it('reads the decade from a release date', () => {
    expect(decadeOf({ release_date: '1999-12-31' })).toBe(1990)
    expect(decadeOf({ release_date: '' })).toBeNull()
  })
})

describe('formatAddedShort', () => {
  it('formats as M/D/YY in UTC', () => {
    expect(formatAddedShort('2026-12-14T23:30:00Z')).toBe('12/14/26')
    expect(formatAddedShort(null)).toBe('—')
  })
})

describe('activeColumnFor', () => {
  it('highlights the column a mode sorts on', () => {
    expect(activeColumnFor('none')).toBe('added')
    expect(activeColumnFor('added')).toBe('added')
    expect(activeColumnFor('year')).toBe('year')
    expect(activeColumnFor('plays')).toBe('plays')
    expect(activeColumnFor('artist')).toBeNull()
  })
})
