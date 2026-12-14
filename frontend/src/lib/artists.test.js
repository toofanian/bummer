import { describe, it, expect } from 'vitest'
import {
  groupByArtist,
  artistStats,
  groupAlbumsByLabel,
  SINGLE_ALBUM_ARTISTS,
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

  it('uses the artist name as the key', () => {
    expect(groupByArtist(ALBUMS)[0].key).toBe('John Coltrane')
  })

  it('does not list an album twice for one artist', () => {
    const dup = [{ service_id: 'd', name: 'D', artists: ['X', 'X'] }]
    expect(groupByArtist(dup)[0].albums).toHaveLength(1)
  })

  it('collapses one-album artists into one group last when singletons is on', () => {
    const groups = groupByArtist(ALBUMS, { singletons: true })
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
