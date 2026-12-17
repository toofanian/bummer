import { describe, it, expect, vi } from 'vitest'
import { libraryIndex, isInLibrary, filterByType, ALBUM_TYPES, createCatalog, artistIdMap } from './catalog'

const LIBRARY = [
  { service_id: 'a1', name: 'Minuit', artists: ['Lila Moreau'] },
  { service_id: 'a2', name: 'Rue des Martyrs', artists: ['Lila Moreau'] },
]

describe('isInLibrary', () => {
  const index = libraryIndex(LIBRARY)

  it('matches by Spotify id', () => {
    expect(isInLibrary(index, { service_id: 'a1', name: 'Other', artists: [{ name: 'X' }] })).toBe(true)
  })

  it('matches another release of the same album by name and first artist', () => {
    expect(isInLibrary(index, { service_id: 'zz', name: 'MINUIT ', artists: [{ name: 'lila moreau', id: 'x' }] })).toBe(true)
  })

  it('is false for albums not in the library', () => {
    expect(isInLibrary(index, { service_id: 'zz', name: 'Minuit', artists: ['Someone Else'] })).toBe(false)
  })
})

describe('filterByType', () => {
  const albums = [
    { service_id: '1', album_type: 'album' },
    { service_id: '2', album_type: 'single' },
    { service_id: '3', album_type: 'compilation' },
  ]

  it('lists the type choices', () => {
    expect(ALBUM_TYPES.map(t => t.label)).toEqual(['All', 'Albums', 'Singles & EPs', 'Compilations'])
  })

  it('keeps only the chosen type', () => {
    expect(filterByType(albums, 'all').map(a => a.service_id)).toEqual(['1', '2', '3'])
    expect(filterByType(albums, 'single').map(a => a.service_id)).toEqual(['2'])
  })
})

describe('artistIdMap', () => {
  it('maps artist names to Spotify ids from raw library albums', () => {
    const raw = [
      { artists: [{ name: 'Lila Moreau', id: 'L1' }, { name: 'Guest', id: 'G1' }] },
      { artists: ['Legacy String Artist'] },
    ]
    expect(artistIdMap(raw)).toEqual({ 'Lila Moreau': 'L1', Guest: 'G1' })
  })
})

function jsonFetch(responses) {
  return vi.fn(async (path) => {
    const key = Object.keys(responses).find(k => path.startsWith(k))
    const body = responses[key]
    if (body instanceof Error) throw body
    return body
  })
}

describe('createCatalog', () => {
  it('loads an artist by id once per session', async () => {
    const get = jsonFetch({ '/catalog/artists/L1': { artist: { id: 'L1', name: 'Lila' }, albums: [{ service_id: 'x' }] } })
    const catalog = createCatalog({ getJson: get, postJson: vi.fn() })
    const first = await catalog.artist({ id: 'L1', name: 'Lila' })
    const second = await catalog.artist({ id: 'L1', name: 'Lila' })
    expect(first.albums).toEqual([{ service_id: 'x' }])
    expect(second).toBe(first)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('finds an artist without an id by searching their exact name', async () => {
    const get = jsonFetch({
      '/catalog/search': { artists: [{ id: 'nope', name: 'Lila Moreau Tribute' }, { id: 'L1', name: 'Lila Moreau' }], albums: [] },
      '/catalog/artists/L1': { artist: { id: 'L1', name: 'Lila Moreau' }, albums: [] },
    })
    const catalog = createCatalog({ getJson: get, postJson: vi.fn() })
    const res = await catalog.artist({ name: 'Lila Moreau' })
    expect(res.artist.id).toBe('L1')
    expect(get.mock.calls[0][0]).toBe('/catalog/search?q=Lila%20Moreau')
  })

  it('answers no albums for an artist Spotify cannot find', async () => {
    const get = jsonFetch({ '/catalog/search': { artists: [], albums: [] } })
    const catalog = createCatalog({ getJson: get, postJson: vi.fn() })
    expect(await catalog.artist({ name: 'Nobody' })).toEqual({ artist: null, albums: [] })
  })

  it('loads label albums and search results with encoded text', async () => {
    const get = jsonFetch({ '/catalog/labels/albums': { albums: [] }, '/catalog/search': { artists: [], albums: [] } })
    const catalog = createCatalog({ getJson: get, postJson: vi.fn() })
    await catalog.label('Maison & Bleue')
    await catalog.search('a b')
    expect(get.mock.calls[0][0]).toBe('/catalog/labels/albums?name=Maison%20%26%20Bleue')
    expect(get.mock.calls[1][0]).toBe('/catalog/search?q=a%20b')
  })

  it('does not keep a failed load', async () => {
    let fail = true
    const get = vi.fn(async () => { if (fail) throw new Error('x'); return { albums: [] } })
    const catalog = createCatalog({ getJson: get, postJson: vi.fn() })
    await expect(catalog.label('L')).rejects.toThrow('x')
    fail = false
    await expect(catalog.label('L')).resolves.toEqual({ albums: [] })
  })

  it('saves an album', async () => {
    const post = vi.fn(async () => ({ album: { service_id: 'a9' } }))
    const catalog = createCatalog({ getJson: vi.fn(), postJson: post })
    expect(await catalog.save('a9')).toEqual({ service_id: 'a9' })
    expect(post).toHaveBeenCalledWith('/catalog/albums/a9/save')
  })
})
