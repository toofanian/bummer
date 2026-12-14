import { describe, it, expect } from 'vitest'
import {
  normalizeLabel,
  splitLabels,
  isSelfReleased,
  groupByLabel,
  sortLabelGroups,
  labelStats,
  formatEra,
  pickRandomAlbum,
  groupAlbumsByArtist,
  groupAlbumsByYear,
  UNKNOWN_LABEL,
  SELF_RELEASED_LABEL,
  SINGLETONS_LABEL,
} from './labels'

const album = (id, label, extra = {}) => ({
  service_id: id,
  name: `Album ${id}`,
  artists: ['Someone'],
  label,
  ...extra,
})

describe('normalizeLabel', () => {
  it.each([
    ['Columbia Records', 'columbia', 'Columbia'],
    ['Columbia', 'columbia', 'Columbia'],
    ['  XL   Recordings ', 'xl', 'XL'],
    ['Warner Records Inc.', 'warner', 'Warner'],
    ['Sub Pop Records LLC', 'sub pop', 'Sub Pop'],
    ['Domino Recording Co.', 'domino recording', 'Domino Recording'],
    ['Beggars Ltd', 'beggars', 'Beggars'],
    ['Interscope Records 2019', 'interscope', 'Interscope'],
    ['Polydor (UK)', 'polydor', 'Polydor'],
    ['Big Machine Entertainment', 'big machine', 'Big Machine'],
    ['COLUMBIA', 'columbia', 'COLUMBIA'],
  ])('%s → key %s', (raw, key, name) => {
    expect(normalizeLabel(raw)).toEqual({ key, name })
  })

  it('keeps the name when stripping would leave nothing', () => {
    expect(normalizeLabel('Music')).toEqual({ key: 'music', name: 'Music' })
    expect(normalizeLabel('Records')).toEqual({ key: 'records', name: 'Records' })
  })

  it('returns empty key for blank input', () => {
    expect(normalizeLabel('   ').key).toBe('')
    expect(normalizeLabel(null).key).toBe('')
  })
})

describe('splitLabels', () => {
  it('splits co-releases on / & , x and ;', () => {
    expect(splitLabels('XL / Beggars')).toEqual(['XL', 'Beggars'])
    expect(splitLabels('Matador & Rough Trade')).toEqual(['Matador', 'Rough Trade'])
    expect(splitLabels('Domino, Rough Trade')).toEqual(['Domino', 'Rough Trade'])
    expect(splitLabels('Warp x Ninja Tune')).toEqual(['Warp', 'Ninja Tune'])
    expect(splitLabels('Warp;Ninja Tune')).toEqual(['Warp', 'Ninja Tune'])
  })

  it('does not split when a part is shorter than 2 characters', () => {
    expect(splitLabels('A / Beggars')).toEqual(['A / Beggars'])
  })

  it('does not split off a bare corporate suffix', () => {
    expect(splitLabels('Warner Records, Inc.')).toEqual(['Warner Records, Inc.'])
  })

  it('does not split allowlisted names on &', () => {
    expect(splitLabels('Mom & Pop')).toEqual(['Mom & Pop'])
    expect(splitLabels('Mom & Pop Music')).toEqual(['Mom & Pop Music'])
  })

  it('returns [] for empty labels', () => {
    expect(splitLabels('')).toEqual([])
    expect(splitLabels(undefined)).toEqual([])
  })
})

describe('isSelfReleased', () => {
  it('is true when the label equals an artist name', () => {
    expect(isSelfReleased(album('1', 'Radiohead Recordings', { artists: ['Radiohead'] }))).toBe(true)
    expect(isSelfReleased(album('1', 'radiohead', { artists: [{ name: 'Radiohead' }] }))).toBe(true)
  })

  it('is false for a normal label', () => {
    expect(isSelfReleased(album('1', 'XL', { artists: ['Radiohead'] }))).toBe(false)
  })

  it('uses copyright when the label is empty', () => {
    expect(isSelfReleased(album('1', '', { artists: ['Bob'], copyright: '© 2020 Bob' }))).toBe(true)
    expect(isSelfReleased(album('1', '', { artists: ['Bob'] }))).toBe(false)
  })
})

describe('groupByLabel', () => {
  it('merges normalized spellings and shows the most common one', () => {
    const groups = groupByLabel([
      album('1', 'Columbia'),
      album('2', 'Columbia Records'),
      album('3', 'Columbia Records'),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBe('Columbia Records')
    expect(groups[0].key).toBe('columbia')
    expect(groups[0].albums.map(a => a.service_id)).toEqual(['1', '2', '3'])
  })

  it('puts co-releases under every label', () => {
    const groups = groupByLabel([album('1', 'XL / Beggars'), album('2', 'XL')])
    expect(groups.map(g => [g.name, g.albums.length])).toEqual([['Beggars', 1], ['XL', 2]])
  })

  it('does not list an album twice in one group', () => {
    const groups = groupByLabel([album('1', 'Columbia / Columbia Records')])
    expect(groups[0].albums).toHaveLength(1)
  })

  it('sorts A–Z with Self-released then Unknown last', () => {
    const groups = groupByLabel([
      album('1', null),
      album('2', 'Bob', { artists: ['Bob'] }),
      album('3', 'Parlophone'),
      album('4', 'Blue Note'),
      album('5', '   '),
    ])
    expect(groups.map(g => g.name)).toEqual(['Blue Note', 'Parlophone', SELF_RELEASED_LABEL, UNKNOWN_LABEL])
    expect(groups.map(g => g.kind)).toEqual(['label', 'label', 'self', 'unknown'])
    expect(groups.at(-1).albums.map(a => a.service_id)).toEqual(['1', '5'])
  })

  it('applies a rename alias', () => {
    const groups = groupByLabel([album('1', 'Columbia Records')], { columbia: 'Sony' })
    expect(groups.map(g => g.name)).toEqual(['Sony'])
    expect(groups[0].key).toBe('sony')
    expect(groups[0].aliasedFrom).toEqual([{ rawKey: 'columbia', name: 'Columbia Records', kind: 'rename' }])
  })

  it('applies a merge alias into an existing group', () => {
    const groups = groupByLabel(
      [album('1', 'Columbia'), album('2', 'Sony Music'), album('3', 'Sony Music')],
      { columbia: 'Sony Music' },
    )
    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBe('Sony Music')
    expect(groups[0].albums).toHaveLength(3)
  })

  it('follows alias chains and survives cycles', () => {
    const chain = groupByLabel([album('1', 'A1'), album('2', 'C1')], { a1: 'B1', b1: 'C1' })
    expect(chain).toHaveLength(1)
    expect(chain[0].name).toBe('C1')
    const cycle = groupByLabel([album('1', 'A1')], { a1: 'B1', b1: 'A1' })
    expect(cycle).toHaveLength(1)
  })

  it('collapses one-album labels into Singletons when asked', () => {
    const albums = [album('1', 'XL'), album('2', 'XL'), album('3', 'Warp'), album('4', 'Domino'), album('5', null)]
    const groups = groupByLabel(albums, {}, { singletons: true })
    expect(groups.map(g => g.name)).toEqual(['XL', SINGLETONS_LABEL, UNKNOWN_LABEL])
    const single = groups.find(g => g.kind === 'singletons')
    expect(single.albums.map(a => a.service_id)).toEqual(['4', '3'])
  })

  it('omits Singletons when there are none', () => {
    const groups = groupByLabel([album('1', 'XL'), album('2', 'XL')], {}, { singletons: true })
    expect(groups.map(g => g.kind)).toEqual(['label'])
  })
})

describe('sortLabelGroups', () => {
  const groups = groupByLabel([
    album('a', 'Alpha', { added_at: '2024-01-01', release_date: '2001-01-01' }),
    album('b1', 'Beta', { added_at: '2023-01-01', release_date: '1990' }),
    album('b2', 'Beta', { added_at: '2023-02-01', release_date: '1995' }),
    album('c1', 'Charlie', { added_at: '2025-01-01', release_date: '2010' }),
    album('c2', 'Charlie', { added_at: '2022-01-01', release_date: '2012' }),
    album('c3', 'Charlie', { added_at: '2022-01-01', release_date: '2014' }),
    album('u', null),
  ])
  const counts = { a: 50, b1: 3, c1: 1 }
  const names = sort => sortLabelGroups(groups, sort, counts).map(g => g.name)

  it('sorts by most albums (default)', () => {
    expect(names('albums')).toEqual(['Charlie', 'Beta', 'Alpha', 'Unknown'])
    expect(names(undefined)).toEqual(['Charlie', 'Beta', 'Alpha', 'Unknown'])
  })
  it('sorts by most played', () => {
    expect(names('plays')).toEqual(['Alpha', 'Beta', 'Charlie', 'Unknown'])
  })
  it('sorts by recently added', () => {
    expect(names('recent')).toEqual(['Charlie', 'Alpha', 'Beta', 'Unknown'])
  })
  it('sorts A–Z', () => {
    expect(names('az')).toEqual(['Alpha', 'Beta', 'Charlie', 'Unknown'])
  })
  it('sorts by oldest era', () => {
    expect(names('era')).toEqual(['Beta', 'Alpha', 'Charlie', 'Unknown'])
  })
})

describe('labelStats', () => {
  const group = {
    albums: [
      album('1', 'X', { artists: ['Ann'], release_date: '2009-03-01' }),
      album('2', 'X', { artists: ['Ann', 'Ben'], release_date: '2021' }),
      album('3', 'X', { artists: ['Ben'], release_date: '2015' }),
      album('4', 'X', { artists: ['Cal'], release_date: '' }),
    ],
  }

  it('computes albums, artists, era, plays and top artist', () => {
    const stats = labelStats(group, { 1: 2, 3: 10 })
    expect(stats).toEqual({
      albums: 4,
      artists: 3,
      eraStart: 2009,
      eraEnd: 2021,
      plays: 12,
      topArtist: 'Ben',
    })
  })

  it('breaks top-artist ties by plays', () => {
    expect(labelStats(group, { 1: 20 }).topArtist).toBe('Ann')
  })

  it('handles empty groups', () => {
    expect(labelStats({ albums: [] }, {})).toEqual({
      albums: 0, artists: 0, eraStart: null, eraEnd: null, plays: 0, topArtist: null,
    })
  })
})

describe('formatEra', () => {
  it('formats a span, a single year or nothing', () => {
    expect(formatEra(2009, 2021)).toBe('2009–2021')
    expect(formatEra(2009, 2009)).toBe('2009')
    expect(formatEra(null, null)).toBe('')
  })
})

describe('pickRandomAlbum', () => {
  const albums = [album('1', 'X'), album('2', 'X')]

  it('returns null for no albums', () => {
    expect(pickRandomAlbum([], {}, () => 0.5)).toBeNull()
  })

  it('weights toward less-played albums', () => {
    // weights: 1/(1+99)=0.01 and 1/(1+0)=1 → total 1.01
    const counts = { 1: 99 }
    expect(pickRandomAlbum(albums, counts, () => 0).service_id).toBe('1')
    expect(pickRandomAlbum(albums, counts, () => 0.02).service_id).toBe('2')
    expect(pickRandomAlbum(albums, counts, () => 0.999).service_id).toBe('2')
  })
})

describe('groupAlbumsByArtist / groupAlbumsByYear', () => {
  const albums = [
    album('1', 'X', { artists: ['Ann'], release_date: '2010' }),
    album('2', 'X', { artists: ['Ben'], release_date: '2001-05-01' }),
    album('3', 'X', { artists: ['Ben', 'Ann'], release_date: '2010' }),
    album('4', 'X', { artists: [{ name: 'Cal' }], release_date: null }),
  ]

  it('groups by primary artist, most albums first', () => {
    expect(groupAlbumsByArtist(albums).map(g => [g.name, g.albums.length])).toEqual([
      ['Ben', 2], ['Ann', 1], ['Cal', 1],
    ])
  })

  it('groups by release year, oldest first, unknown last', () => {
    expect(groupAlbumsByYear(albums).map(g => [g.year, g.albums.length])).toEqual([
      ['2001', 1], ['2010', 2], ['Unknown year', 1],
    ])
  })
})

describe('artist aliases on label pages (#228)', () => {
  const albums = [
    album('1', 'X', { artists: ['Prince'], release_date: '1984' }),
    album('2', 'X', { artists: ['The Artist Formerly Known as Prince'], release_date: '1996' }),
    album('3', 'X', { artists: ['Ann'], release_date: '2001' }),
  ]
  const aliases = { 'the artist formerly known as prince': 'Prince' }

  it('labelStats counts merged artists once', () => {
    expect(labelStats({ albums }, {}, aliases)).toMatchObject({ artists: 2, topArtist: 'Prince' })
  })

  it('groupAlbumsByArtist sections merged artists together', () => {
    expect(groupAlbumsByArtist(albums, aliases).map(g => [g.name, g.albums.length])).toEqual([
      ['Prince', 2], ['Ann', 1],
    ])
  })

  it('groupAlbumsByArtist merges case variants without aliases', () => {
    const messy = [album('1', 'X', { artists: ['ann'] }), album('2', 'X', { artists: ['Ann'] }), album('3', 'X', { artists: ['Ann'] })]
    expect(groupAlbumsByArtist(messy).map(g => [g.name, g.albums.length])).toEqual([['Ann', 3]])
  })
})

describe('label alias kinds', () => {
  it('marks a lone aliased source as a rename and others as merges', () => {
    const albums = [album('1', 'Hinterland'), album('2', 'Other Label'), album('3', 'Other Label')]
    const renamed = groupByLabel(albums, { hinterland: 'Hinterland Sound' })
    expect(renamed.find(g => g.name === 'Hinterland Sound').aliasedFrom[0].kind).toBe('rename')
    const merged = groupByLabel(albums, { hinterland: 'Other Label' })
    expect(merged.find(g => g.name === 'Other Label').aliasedFrom[0].kind).toBe('merge')
  })
})
