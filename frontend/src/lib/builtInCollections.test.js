import { describe, it, expect } from 'vitest'
import {
  albumSection,
  buildDecadeBins,
  binSections,
  buildGenreBins,
  genreSection,
  isBuiltInId,
} from './builtInCollections'


let n = 0
function album(over = {}) {
  n += 1
  return {
    service_id: `id${n}`,
    name: `Album ${n}`,
    artists: ['Someone'],
    release_date: '2015-01-01',
    total_tracks: 10,
    album_type: 'album',
    image_url: null,
    ...over,
  }
}


describe('genreSection', () => {
  it.each([
    ['indie folk', 'Folk & Country'],
    ['deep house', 'Electronic'],
    ['spiritual jazz', 'Jazz'],
    ['trip hop', 'Electronic'],
    ['east coast hip hop', 'Hip-Hop'],
    ['neo soul', 'Soul & R&B'],
    ['garage rock', 'Rock'],
    ['indie pop', 'Pop'],
    ['shoegaze', 'Rock'],
    ['death metal', 'Metal'],
    ['pop punk', 'Punk'],
    ['afrobeat', 'World'],
    ['reggaeton', 'Latin'],
    ['roots reggae', 'Reggae'],
    ['delta blues', 'Blues'],
    ['video game music', 'Soundtracks'],
    ['baroque', 'Classical'],
    ['dream pop', 'Pop'],
  ])('%s -> %s', (genre, section) => {
    expect(genreSection(genre)).toBe(section)
  })

  it('returns null for unknown or empty genres', () => {
    expect(genreSection('zzz')).toBeNull()
    expect(genreSection('')).toBeNull()
  })
})

describe('albumSection', () => {
  it('first artist counts double', () => {
    const a = album({ artists: ['Jazz Guy', 'Rock Gal'] })
    expect(albumSection(a, { 'Jazz Guy': ['jazz'], 'Rock Gal': ['rock'] })).toBe('Jazz')
  })

  it('majority of genre tags wins', () => {
    const a = album({ artists: ['X'] })
    expect(albumSection(a, { X: ['rock', 'indie rock', 'jazz'] })).toBe('Rock')
  })

  it('accepts {name} artist objects and returns null without genres', () => {
    expect(albumSection(album({ artists: [{ name: 'X', id: '1' }] }), { X: ['techno'] })).toBe('Electronic')
    expect(albumSection(album({ artists: ['Nobody'] }), {})).toBeNull()
  })
})

describe('isBuiltInId', () => {
  it('recognises built-in ids only', () => {
    expect(isBuiltInId('builtin:genre:jazz')).toBe(true)
    expect(isBuiltInId('builtins-are-cool')).toBe(false)
    expect(isBuiltInId('3f0c-uuid')).toBe(false)
    expect(isBuiltInId(null)).toBe(false)
  })
})

describe('buildGenreBins', () => {
  it('returns no bins for an empty library', () => {
    expect(buildGenreBins([], {})).toEqual([])
  })

  it('files each album in one bin, A–Z by artist, and hides small bins', () => {
    const jazz = ['The Zed Trio', 'Abe', 'Mo'].map(name => album({ artists: [name] }))
    const lonelyRock = album({ artists: ['Rocker'] })
    const genres = { 'The Zed Trio': ['jazz'], Abe: ['bebop'], Mo: ['jazz', 'soul jazz'], Rocker: ['rock'] }
    const bins = buildGenreBins([...jazz, lonelyRock], genres)
    expect(bins).toHaveLength(1)
    expect(bins[0]).toMatchObject({ kind: 'genre', id: 'builtin:genre:jazz', name: 'Jazz', builtin: true, album_count: 3 })
    expect(bins[0].albums.map(a => a.artists[0])).toEqual(['Abe', 'Mo', 'The Zed Trio'])
  })

  it('sorts bins by name and slugs "&"', () => {
    const albums = [
      ...[1, 2, 3].map(() => album({ artists: ['R'] })),
      ...[1, 2, 3].map(() => album({ artists: ['F'] })),
    ]
    expect(buildGenreBins(albums, { R: ['rock'], F: ['folk'] }).map(b => b.id))
      .toEqual(['builtin:genre:folk-and-country', 'builtin:genre:rock'])
  })

  it('leaves out Various Artists compilations and albums with no known genre', () => {
    const albums = [
      ...[1, 2, 3].map(() => album({ artists: ['R'] })),
      album({ artists: ['Various Artists'] }),
      album({ artists: ['Unknown'] }),
    ]
    const bins = buildGenreBins(albums, { R: ['rock'], 'Various Artists': ['rock'] })
    expect(bins[0].album_count).toBe(3)
  })
})

describe('buildDecadeBins', () => {
  it('newest decade first, albums in release order, small decades hidden', () => {
    const albums = [
      album({ release_date: '1977-05-01' }),
      album({ release_date: '1974' }),
      album({ release_date: '1979-01' }),
      album({ release_date: '2012-01-01' }),
      album({ release_date: '2015-01-01' }),
      album({ release_date: '2019-01-01' }),
      album({ release_date: '1991-01-01' }),
      album({ release_date: null }),
    ]
    const bins = buildDecadeBins(albums)
    expect(bins.map(b => [b.id, b.name])).toEqual([['builtin:decade:2010s', '2010s'], ['builtin:decade:1970s', '1970s']])
    expect(bins[1].albums.map(a => a.release_date)).toEqual(['1974', '1977-05-01', '1979-01'])
  })
})

describe('binSections', () => {
  it('genre bins: one divider per artist initial, "The" ignored, # for the rest', () => {
    const albums = ['Abe', 'Ana', 'The Beatniks', 'Bo', 'Ólafur', '9 Lives'].map(name => album({ artists: [name] }))
    const [bin] = buildGenreBins(albums, Object.fromEntries(albums.map(a => [a.artists[0], ['jazz']])))
    expect(binSections(bin).map(s => [s.title, s.albums.length])).toEqual([['#', 1], ['A', 2], ['B', 2], ['O', 1]])
  })

  it('decade bins: one divider per year', () => {
    const albums = ['1974', '1977-05-01', '1977-09-01'].map(d => album({ release_date: d }))
    const [bin] = buildDecadeBins(albums)
    expect(binSections(bin).map(s => [s.title, s.albums.length])).toEqual([['1974', 1], ['1977', 2]])
  })
})
