import { describe, it, expect } from 'vitest'
import {
  normalizeLabel,
  splitLabels,
  isSelfReleased,
  groupByLabel,
  sortLabelGroups,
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
    expect(groups[0].aliasedFrom).toEqual([{ rawKey: 'columbia', name: 'Columbia Records' }])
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

describe('label name cache (#496)', () => {
  it('normalizes each spelling once: the same answer object for the same input', () => {
    expect(normalizeLabel('Warp Records')).toBe(normalizeLabel('Warp Records'))
    expect(normalizeLabel('Warp Records')).toEqual({ key: 'warp', name: 'Warp' })
  })

  it('splitLabels hands out its own copy each time', () => {
    const a = splitLabels('Warp / Bleep')
    a.push('x')
    expect(splitLabels('Warp / Bleep')).toEqual(['Warp', 'Bleep'])
  })
})

describe('groupByLabel reuse (#496)', () => {
  const albums = [
    { service_id: 'a', name: 'A', artists: ['X'], label: 'Warp Records' },
    { service_id: 'b', name: 'B', artists: ['Y'], label: 'Warp' },
  ]
  it('groups the same list once for the same aliases, handing out its own array', () => {
    const aliases = {}
    const first = groupByLabel(albums, aliases)
    const again = groupByLabel(albums, aliases)
    expect(again).not.toBe(first)
    expect(again[0]).toBe(first[0])
    first.pop()
    expect(groupByLabel(albums, aliases)).toHaveLength(1)
  })
  it('groups afresh for a new list or other aliases', () => {
    const aliases = {}
    const first = groupByLabel(albums, aliases)
    expect(groupByLabel([...albums], aliases)[0]).not.toBe(first[0])
    expect(groupByLabel(albums, { warp: 'Bleep' })[0].name).toBe('Bleep')
  })
})
