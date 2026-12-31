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
  it('lists None, Added, Artist, Year and Plays in that order (no Title)', () => {
    expect(ORGANIZE_OPTIONS.map(o => o.value)).toEqual(['none', 'added', 'artist', 'year', 'plays'])
    expect(ORGANIZE_OPTIONS.map(o => o.label)).toEqual(['None', 'Added', 'Artist', 'Year', 'Plays'])
  })
})

const ids = groups => groups[0].albums.map(a => a.service_id)

describe('organizeAlbums', () => {
  it('always gives one untitled group: sorted, never grouped', () => {
    for (const mode of ['none', 'added', 'artist', 'year', 'plays', 'bogus']) {
      const groups = organizeAlbums([album('a'), album('b')], mode)
      expect(groups).toHaveLength(1)
      expect(groups[0].label).toBeNull()
    }
  })

  it('none: A–Z by title, accents and case folded', () => {
    expect(ids(organizeAlbums([
      album('x', { name: 'Quarry' }),
      album('y', { name: 'anatolia' }),
      album('z', { name: 'Ária' }),
    ], 'none'))).toEqual(['y', 'z', 'x'])
  })

  it('added: newest added first', () => {
    expect(ids(organizeAlbums([
      album('a', { added_at: '2026-11-03T00:00:00Z' }),
      album('b', { added_at: '2026-12-14T00:00:00Z' }),
      album('c', { added_at: '2026-12-02T00:00:00Z' }),
    ], 'added'))).toEqual(['b', 'c', 'a'])
  })

  it('artist: A–Z by artist, each artist by oldest release first', () => {
    expect(ids(organizeAlbums([
      album('z2', { artists: ['Zed'], release_date: '2019' }),
      album('z1', { artists: ['Zed'], release_date: '2001' }),
      album('a1', { artists: ['Ábba'] }),
      album('b1', { artists: ['beta'] }),
    ], 'artist'))).toEqual(['a1', 'b1', 'z1', 'z2'])
  })

  it('year: newest release first, unknown years last', () => {
    expect(ids(organizeAlbums([
      album('a', { release_date: '1979-05-01' }),
      album('b', { release_date: '2023' }),
      album('d', { release_date: null }),
      album('c', { release_date: '2020-02' }),
    ], 'year'))).toEqual(['b', 'c', 'a', 'd'])
  })

  it('plays: most played first, ties A–Z', () => {
    const counts = { a: 25, b: 12, c: 12, d: 0 }
    expect(ids(organizeAlbums(['d', 'c', 'b', 'a'].map(id => album(id)), 'plays', counts))).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('decadeOf', () => {
  it('reads the decade from a release date', () => {
    expect(decadeOf({ release_date: '1999-12-31' })).toBe(1990)
    expect(decadeOf({ release_date: '' })).toBeNull()
  })
})

describe('formatAddedShort', () => {
  // Same format as the album, artist and label pages (Alex, Dec 27).
  it('formats as "Dec 14, 2026" in UTC', () => {
    expect(formatAddedShort('2026-12-14T23:30:00Z')).toBe('Dec 14, 2026')
    expect(formatAddedShort(null)).toBe('—')
  })
})

describe('activeColumnFor', () => {
  it('highlights the column a mode sorts on', () => {
    expect(activeColumnFor('none')).toBeNull()
    expect(activeColumnFor('added')).toBe('added')
    expect(activeColumnFor('year')).toBe('year')
    expect(activeColumnFor('plays')).toBe('plays')
    expect(activeColumnFor('artist')).toBeNull()
  })
})
