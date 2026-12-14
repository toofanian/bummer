import { describe, it, expect } from 'vitest'
import {
  groupByArtist,
  artistStats,
  groupAlbumsByLabel,
  SINGLE_ALBUM_ARTISTS,
  resolveArtistKey,
} from './artists'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: [{ name: 'Radiohead' }], label: 'Parlophone', release_date: '1997', added_at: '2024-01-01' },
  { service_id: 'a2', name: 'Kid A', artists: [{ name: 'Radiohead' }], label: 'Parlophone Records', release_date: '2000', added_at: '2024-02-01' },
  { service_id: 'a3', name: 'In Rainbows', artists: [{ name: 'Radiohead' }], label: 'XL Recordings', release_date: '2007-10-10', added_at: '2024-06-01' },
  { service_id: 'b1', name: 'Blue Train', artists: ['John Coltrane'], label: 'Blue Note', release_date: '1958', added_at: '2024-03-01' },
  { service_id: 'c1', name: 'Collab', artists: ['Portishead', 'John Coltrane'], label: null, release_date: '1994', added_at: '2024-04-01' },
]

describe('groupByArtist', () => {
  it('groups albums by each credited artist, A–Z', () => {
    const groups = groupByArtist(ALBUMS)
    expect(groups.map(g => g.name)).toEqual(['John Coltrane', 'Portishead', 'Radiohead'])
    expect(groups.every(g => g.kind === 'artist')).toBe(true)
    expect(groups.find(g => g.name === 'John Coltrane').albums.map(a => a.service_id)).toEqual(['b1', 'c1'])
  })

  it('uses the normalized artist name as the key', () => {
    expect(groupByArtist(ALBUMS)[0].key).toBe('john coltrane')
  })

  it('does not list an album twice for one artist', () => {
    const dup = [{ service_id: 'd', name: 'D', artists: ['X', 'X'] }]
    expect(groupByArtist(dup)[0].albums).toHaveLength(1)
  })

  it('collapses one-album artists into one group last when singletons is on', () => {
    const groups = groupByArtist(ALBUMS, {}, { singletons: true })
    expect(groups.map(g => g.name)).toEqual(['John Coltrane', 'Radiohead', SINGLE_ALBUM_ARTISTS])
    const single = groups.at(-1)
    expect(single.kind).toBe('singletons')
    expect(single.albums.map(a => a.service_id)).toEqual(['c1'])
  })

  it('handles albums with no artists', () => {
    expect(groupByArtist([{ service_id: 'z', name: 'Z' }])).toEqual([])
  })
})

describe('artistStats', () => {
  it('counts albums, labels, era, plays and top label', () => {
    const group = groupByArtist(ALBUMS).find(g => g.name === 'Radiohead')
    expect(artistStats(group, { a3: 5, a1: 1 })).toEqual({
      albums: 3,
      labels: 2,
      eraStart: 1997,
      eraEnd: 2007,
      plays: 6,
      topLabel: 'Parlophone',
    })
  })

  it('breaks top-label ties by plays', () => {
    const albums = [
      { service_id: 'x1', name: 'x1', artists: ['A'], label: 'One', release_date: '2001' },
      { service_id: 'x2', name: 'x2', artists: ['A'], label: 'Two', release_date: '2002' },
    ]
    expect(artistStats({ albums }, { x2: 3 }).topLabel).toBe('Two')
  })

  it('has no top label when no album has a label', () => {
    const albums = [{ service_id: 'x', name: 'x', artists: ['A'], label: null }]
    const s = artistStats({ albums })
    expect(s.labels).toBe(0)
    expect(s.topLabel).toBeNull()
    expect(s.eraStart).toBeNull()
  })

  it('applies label aliases', () => {
    const group = groupByArtist(ALBUMS).find(g => g.name === 'Radiohead')
    expect(artistStats(group, {}, { xl: 'Parlophone' }).labels).toBe(1)
  })
})

describe('groupAlbumsByLabel', () => {
  it('sections albums by cleaned label, most albums first, Unknown last', () => {
    const albums = [...ALBUMS.slice(0, 3), ALBUMS[4]]
    const sections = groupAlbumsByLabel(albums)
    expect(sections.map(s => s.name)).toEqual(['Parlophone', 'XL Recordings', 'Unknown'])
    expect(sections[0].albums.map(a => a.service_id)).toEqual(['a1', 'a2'])
  })

  it('applies label aliases', () => {
    const sections = groupAlbumsByLabel(ALBUMS.slice(0, 3), { xl: 'Parlophone' })
    expect(sections.map(s => s.name)).toEqual(['Parlophone'])
  })
})

const a = (id, artists, extra = {}) => ({ service_id: id, name: id, artists, ...extra })

describe('groupByArtist: messy names', () => {
  it('groups case and whitespace variants, showing the most common spelling', () => {
    const albums = [a('1', ['Bon Iver']), a('2', ['bon iver']), a('3', ['  Bon   Iver ']), a('4', ['Bon Iver'])]
    const groups = groupByArtist(albums)
    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBe('Bon Iver')
    expect(groups[0].key).toBe('bon iver')
    expect(groups[0].albums).toHaveLength(4)
  })

  it('treats composed and decomposed accents as one artist', () => {
    const groups = groupByArtist([a('1', ['Sigur Ro\u0301s']), a('2', ['Sigur R\u00f3s'])])
    expect(groups).toHaveLength(1)
  })

  it('skips blank artist names', () => {
    expect(groupByArtist([a('1', ['  ', ''])])).toEqual([])
  })

  it('keeps the most common raw spelling as imageName', () => {
    const groups = groupByArtist([a('1', ['Bon Iver']), a('2', ['bon iver']), a('3', ['Bon Iver'])])
    expect(groups[0].imageName).toBe('Bon Iver')
  })
})

describe('groupByArtist: aliases', () => {
  const albums = [
    a('p1', ['Prince'], { release_date: '1984' }),
    a('p2', ['Prince'], { release_date: '1987' }),
    a('t1', ['The Artist Formerly Known as Prince'], { release_date: '1996' }),
    a('x', ['Someone Else']),
  ]

  it('merges one artist into another', () => {
    const groups = groupByArtist(albums, { 'the artist formerly known as prince': 'Prince' })
    expect(groups.map(g => g.name)).toEqual(['Prince', 'Someone Else'])
    const prince = groups[0]
    expect(prince.key).toBe('prince')
    expect(prince.albums.map(x => x.service_id)).toEqual(['p1', 'p2', 't1'])
    expect(prince.aliasedFrom).toEqual([
      { rawKey: 'the artist formerly known as prince', name: 'The Artist Formerly Known as Prince', kind: 'merge' },
    ])
    expect(prince.imageName).toBe('Prince')
  })

  it('renames an artist and keeps its own spelling for the photo', () => {
    const groups = groupByArtist(albums, { prince: 'Prince (all eras)' })
    const g = groups.find(x => x.name === 'Prince (all eras)')
    expect(g.key).toBe('prince (all eras)')
    expect(g.imageName).toBe('Prince')
    expect(g.aliasedFrom).toEqual([{ rawKey: 'prince', name: 'Prince', kind: 'rename' }])
  })

  it('a case-only rename keeps the key and changes the name', () => {
    const groups = groupByArtist([a('1', ['bon iver'])], { 'bon iver': 'Bon Iver' })
    expect(groups[0]).toMatchObject({ key: 'bon iver', name: 'Bon Iver', imageName: 'bon iver' })
    expect(groups[0].aliasedFrom[0].kind).toBe('rename')
  })

  it('follows chains of aliases and stops on cycles', () => {
    const chain = groupByArtist(albums, { 'the artist formerly known as prince': 'Prince', prince: 'Prince (all eras)' })
    expect(chain.find(g => g.name === 'Prince (all eras)').albums).toHaveLength(3)
    const cyc = groupByArtist([a('1', ['A']), a('2', ['B'])], { a: 'B', b: 'A' })
    expect(cyc.reduce((n, g) => n + g.albums.length, 0)).toBe(2)
  })

  it('lists an album once when two of its artists merge', () => {
    const groups = groupByArtist([a('1', ['Prince', 'The Artist Formerly Known as Prince'])], {
      'the artist formerly known as prince': 'Prince',
    })
    expect(groups).toHaveLength(1)
    expect(groups[0].albums).toHaveLength(1)
  })

  it('applies aliases before collapsing single-album artists', () => {
    const groups = groupByArtist(
      [a('1', ['Solo Name']), a('2', ['Solo Name & the Band']), a('3', ['Loner'])],
      { 'solo name & the band': 'Solo Name' },
      { singletons: true },
    )
    expect(groups.map(g => [g.name, g.albums.length])).toEqual([['Solo Name', 2], [SINGLE_ALBUM_ARTISTS, 1]])
  })
})

describe('resolveArtistKey', () => {
  it('maps a raw artist name to its group key through aliases', () => {
    expect(resolveArtistKey('The Artist Formerly Known as Prince', { 'the artist formerly known as prince': 'Prince' })).toBe('prince')
    expect(resolveArtistKey('  Bon  IVER', {})).toBe('bon iver')
  })
})
