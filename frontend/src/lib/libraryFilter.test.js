import { describe, it, expect } from 'vitest'
import { builtInFilters, filterLibraryAlbums, filterLabel, filterExistsIn, genreLabel, sameFilter } from './libraryFilter'

const a = (id, year, artists = ['X']) => ({ service_id: id, name: id, artists, release_date: year ? `${year}-01-01` : null })
const albums = [a('a1', 2012, ['Miles']), a('a2', 2015, ['Miles']), a('a3', 2019, ['Miles']), a('a4', 1975, ['Joni']), a('a5', null, ['Joni'])]
const artistGenres = { Miles: ['jazz'], Joni: ['folk'] }

describe('builtInFilters', () => {
  it('lists genres with enough albums and every decade, newest first', () => {
    const { genres, decades } = builtInFilters(albums, artistGenres)
    expect(genres.map(g => g.name)).toEqual(['Jazz'])
    expect(genres[0]).toMatchObject({ kind: 'genre', id: 'genre:jazz', count: 3 })
    expect(decades.map(d => d.id)).toEqual([2010, 1970])
    expect(decades[0]).toMatchObject({ kind: 'decade', name: '2010s', decade: 2010, count: 3 })
    expect(decades[1]).toMatchObject({ count: 1 })
  })

  it('uses each Spotify genre as its own filter, most albums first', () => {
    const lib = [
      a('b1', 2001, ['Emo Band']), a('b2', 2002, ['Emo Band']), a('b3', 2003, ['Emo Band']),
      a('b4', 2004, ['Other Emo']), a('b5', 2005, ['Duo', 'Other Emo']), a('b6', 2006, ['Solo']),
    ]
    const genres = {
      'Emo Band': ['midwest emo', 'emo'],
      'Other Emo': ['emo', 'math rock'],
      Duo: ['math rock'],
      Solo: ['math rock'],
    }
    const { genres: out } = builtInFilters(lib, genres)
    // emo 5, math rock 3 (b5 counted once), midwest emo 3; ties A–Z.
    expect(out.map(g => [g.name, g.count])).toEqual([['Emo', 5], ['Math Rock', 3], ['Midwest Emo', 3]])
    const ctx = { builtIn: { genres: out } }
    expect(filterLibraryAlbums(lib, { kind: 'genre', id: 'genre:math rock' }, ctx).map(x => x.service_id)).toEqual(['b4', 'b5', 'b6'])
  })

  it('skips genres with fewer than 3 albums', () => {
    const lib = [a('c1', 2001, ['A']), a('c2', 2002, ['A'])]
    expect(builtInFilters(lib, { A: ['shoegaze'] }).genres).toEqual([])
  })
})

describe('genreLabel', () => {
  it('title-cases Spotify genres and keeps abbreviations upper case', () => {
    expect(genreLabel('midwest emo')).toBe('Midwest Emo')
    expect(genreLabel('lo-fi indie')).toBe('Lo-Fi Indie')
    expect(genreLabel('alternative r&b')).toBe('Alternative R&B')
    expect(genreLabel('idm')).toBe('IDM')
    expect(genreLabel('uk garage')).toBe('UK Garage')
  })
})

describe('filterLibraryAlbums', () => {
  const ctx = { builtIn: builtInFilters(albums, artistGenres), folders: [], collectionFoldersMap: {}, albumCollectionMap: { a4: ['t1'] } }
  it('passes everything with no filter', () => {
    expect(filterLibraryAlbums(albums, null, ctx)).toHaveLength(5)
  })
  it('filters by genre, decade and tag', () => {
    expect(filterLibraryAlbums(albums, { kind: 'genre', id: 'genre:jazz' }, ctx).map(x => x.service_id)).toEqual(['a1', 'a2', 'a3'])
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
    expect(filterLabel({ kind: 'genre', id: 'genre:jazz' }, ctx)).toBe('Jazz')
    expect(filterLabel({ kind: 'decade', id: 2010 }, ctx)).toBe('2010s')
  })
  it('knows when a filter target is gone', () => {
    expect(filterExistsIn({ kind: 'decade', id: 1990 }, ctx)).toBe(false)
    expect(filterExistsIn({ kind: 'genre', id: 'genre:jazz' }, ctx)).toBe(true)
    expect(filterExistsIn({ kind: 'tag', id: 'nope' }, ctx)).toBe(false)
  })
  it('compares filters', () => {
    expect(sameFilter(null, null)).toBe(true)
    expect(sameFilter({ kind: 'decade', id: 2010 }, { kind: 'decade', id: 2010 })).toBe(true)
    expect(sameFilter({ kind: 'decade', id: 2010 }, null)).toBe(false)
  })
})
