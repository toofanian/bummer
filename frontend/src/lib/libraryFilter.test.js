import { describe, it, expect } from 'vitest'
import { builtInFilters, filterLibraryAlbums, filterLabel, filterExistsIn, sameFilter } from './libraryFilter'

const a = (id, year, artists = ['X']) => ({ service_id: id, name: id, artists, release_date: year ? `${year}-01-01` : null })
const albums = [a('a1', 2012, ['Miles']), a('a2', 2015, ['Miles']), a('a3', 2019, ['Miles']), a('a4', 1975, ['Joni']), a('a5', null, ['Joni'])]
const artistGenres = { Miles: ['jazz'], Joni: ['folk'] }

describe('builtInFilters', () => {
  it('lists genres with enough albums and every decade, newest first', () => {
    const { genres, decades } = builtInFilters(albums, artistGenres)
    expect(genres.map(g => g.name)).toEqual(['Jazz'])
    expect(genres[0]).toMatchObject({ kind: 'genre', id: 'builtin:genre:jazz' })
    expect(decades.map(d => d.id)).toEqual([2010, 1970])
    expect(decades[0]).toMatchObject({ kind: 'decade', name: '2010s', decade: 2010 })
  })
})

describe('filterLibraryAlbums', () => {
  const ctx = { builtIn: builtInFilters(albums, artistGenres), folders: [], collectionFoldersMap: {}, albumCollectionMap: { a4: ['t1'] } }
  it('passes everything with no filter', () => {
    expect(filterLibraryAlbums(albums, null, ctx)).toHaveLength(5)
  })
  it('filters by genre, decade and tag', () => {
    expect(filterLibraryAlbums(albums, { kind: 'genre', id: 'builtin:genre:jazz' }, ctx).map(x => x.service_id)).toEqual(['a1', 'a2', 'a3'])
    expect(filterLibraryAlbums(albums, { kind: 'decade', id: 1970 }, ctx).map(x => x.service_id)).toEqual(['a4'])
    expect(filterLibraryAlbums(albums, { kind: 'tag', id: 't1' }, ctx).map(x => x.service_id)).toEqual(['a4'])
  })
})

describe('filterLabel / filterExistsIn / sameFilter', () => {
  const ctx = { builtIn: builtInFilters(albums, artistGenres), folders: [{ id: 'f1', name: 'Moods' }], collections: [{ id: 't1', name: 'Car' }] }
  it('names each kind', () => {
    expect(filterLabel(null, ctx)).toBe('All albums')
    expect(filterLabel({ kind: 'tag', id: 't1' }, ctx)).toBe('Car')
    expect(filterLabel({ kind: 'folder', id: 'f1' }, ctx)).toBe('Moods')
    expect(filterLabel({ kind: 'genre', id: 'builtin:genre:jazz' }, ctx)).toBe('Jazz')
    expect(filterLabel({ kind: 'decade', id: 2010 }, ctx)).toBe('2010s')
  })
  it('knows when a filter target is gone', () => {
    expect(filterExistsIn({ kind: 'decade', id: 1990 }, ctx)).toBe(false)
    expect(filterExistsIn({ kind: 'genre', id: 'builtin:genre:jazz' }, ctx)).toBe(true)
    expect(filterExistsIn({ kind: 'tag', id: 'nope' }, ctx)).toBe(false)
  })
  it('compares filters', () => {
    expect(sameFilter(null, null)).toBe(true)
    expect(sameFilter({ kind: 'decade', id: 2010 }, { kind: 'decade', id: 2010 })).toBe(true)
    expect(sameFilter({ kind: 'decade', id: 2010 }, null)).toBe(false)
  })
})
