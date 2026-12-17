import { describe, it, expect } from 'vitest'
import {
  groupByArtist,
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

  it('handles albums with no artists', () => {
    expect(groupByArtist([{ service_id: 'z', name: 'Z' }])).toEqual([])
  })
})
