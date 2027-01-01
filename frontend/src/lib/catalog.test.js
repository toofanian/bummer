import { describe, it, expect, vi } from 'vitest'
import { libraryIndex, isInLibrary, filterByType, ALBUM_TYPES, createCatalog } from './catalog'

const LIBRARY = [
  { service_id: 'a1', name: 'Minuit', artists: ['Lila Moreau'] },
  { service_id: 'a2', name: 'Rue des Martyrs', artists: ['Lila Moreau'] },
]

describe('isInLibrary', () => {
  const index = libraryIndex(LIBRARY)

  it('matches by album id', () => {
    expect(isInLibrary(index, { service_id: 'a1', name: 'Other', artists: [{ name: 'X' }] })).toBe(true)
  })

  it('matches the same album from another source by name and first artist', () => {
    expect(isInLibrary(index, { service_id: 'mb:zz', name: 'MINUIT ', artists: [{ name: 'lila moreau', id: 'mb:x' }] })).toBe(true)
  })

  it('sets a remaster note aside, so the same album shows once (#551)', () => {
    const idx = libraryIndex([{ service_id: 's1', name: 'Abbey Road (Remastered 2019)', artists: ['The Beatles'] }])
    expect(isInLibrary(idx, { service_id: 'mb:ab', name: 'Abbey Road', artists: [{ name: 'The Beatles' }] })).toBe(true)
    const idx2 = libraryIndex([{ service_id: 's2', name: 'Abbey Road', artists: ['The Beatles'] }])
    expect(isInLibrary(idx2, { service_id: 'x', name: 'Abbey Road - 2009 Remaster', artists: ['The Beatles'] })).toBe(true)
    // A deluxe or live edition is another album.
    expect(isInLibrary(idx2, { service_id: 'y', name: 'Abbey Road (Super Deluxe Edition)', artists: ['The Beatles'] })).toBe(false)
  })

  it('is false for albums not in the library', () => {
    expect(isInLibrary(index, { service_id: 'zz', name: 'Minuit', artists: ['Someone Else'] })).toBe(false)
  })
})

describe('filterByType', () => {
  const albums = [
    { service_id: '1', album_type: 'album' },
    { service_id: '2', album_type: 'ep' },
  ]

  it('lists the type choices MusicBrainz has', () => {
    expect(ALBUM_TYPES.map(t => t.label)).toEqual(['All', 'Albums', 'EPs'])
  })

  it('keeps only the chosen type', () => {
    expect(filterByType(albums, 'all').map(a => a.service_id)).toEqual(['1', '2'])
    expect(filterByType(albums, 'ep').map(a => a.service_id)).toEqual(['2'])
  })
})

const album = (id, name, artist, artistId = `mb:${artist}`) => ({ service_id: `mb:${id}`, name, artists: [{ id: artistId, name: artist }], album_type: 'album' })

function fakeClient(over = {}) {
  return {
    searchAlbums: vi.fn(async () => [album('1', 'Blue Train', 'John Coltrane'), album('2', 'Duo', 'John Coltrane'), album('3', 'Other', 'Someone')]),
    searchArtists: vi.fn(async () => [{ id: 'mb:jc', name: 'John Coltrane', disambiguation: '' }, { id: 'mb:x', name: 'John Coltrane Jr' }]),
    searchLabels: vi.fn(async () => [{ id: 'mb:bn', name: 'Blue Note', disambiguation: '' }]),
    getArtistAlbums: vi.fn(async () => [album('1', 'Blue Train', 'John Coltrane')]),
    getLabelAlbums: vi.fn(async () => [album('1', 'Blue Train', 'John Coltrane')]),
    getAlbum: vi.fn(async () => ({ album: album('1', 'Blue Train', 'John Coltrane'), tracks: [], links: [] })),
    ...over,
  }
}

describe('createCatalog (MusicBrainz, #397)', () => {
  it('search answers albums, and the artists credited on them that match the text, with one request', async () => {
    const client = fakeClient()
    const res = await createCatalog({ client }).search('coltrane')
    expect(res.albums.map(a => a.name)).toEqual(['Blue Train', 'Duo', 'Other'])
    expect(res.artists).toEqual([{ id: 'mb:John Coltrane', name: 'John Coltrane', image_url: null }])
    expect(client.searchArtists).not.toHaveBeenCalled()
  })

  it('opens a catalogue artist by its mb: id', async () => {
    const client = fakeClient()
    const res = await createCatalog({ client }).artist({ id: 'mb:b625448e-bf4a-41c3-a421-72ad46cdb831', name: 'John Coltrane' })
    expect(client.getArtistAlbums).toHaveBeenCalledWith('b625448e-bf4a-41c3-a421-72ad46cdb831')
    expect(client.searchArtists).not.toHaveBeenCalled()
    expect(res.artist).toEqual({ id: 'mb:b625448e-bf4a-41c3-a421-72ad46cdb831', name: 'John Coltrane', image_url: null })
    expect(res.albums).toHaveLength(1)
  })

  it('finds a library artist (no mb: id) by their exact name', async () => {
    const client = fakeClient()
    const res = await createCatalog({ client }).artist({ id: 'spotifyid', name: 'john coltrane' })
    expect(client.searchArtists).toHaveBeenCalledWith('john coltrane')
    expect(client.getArtistAlbums).toHaveBeenCalledWith('jc')
    expect(res.albums).toHaveLength(1)
  })

  it('answers no albums for an artist MusicBrainz has no exact match for', async () => {
    const client = fakeClient({ searchArtists: vi.fn(async () => [{ id: 'mb:x', name: 'Somebody' }]) })
    expect(await createCatalog({ client }).artist({ name: 'Nobody' })).toEqual({ artist: null, albums: [] })
    expect(client.getArtistAlbums).not.toHaveBeenCalled()
  })

  it('finds a label by its name, ignoring "Records" and case', async () => {
    const client = fakeClient()
    const res = await createCatalog({ client }).label('blue note records')
    expect(client.getLabelAlbums).toHaveBeenCalledWith('bn')
    expect(res.albums).toHaveLength(1)
  })

  it('answers no albums for a label MusicBrainz has no match for', async () => {
    const client = fakeClient({ searchLabels: vi.fn(async () => []) })
    expect(await createCatalog({ client }).label('Nope')).toEqual({ albums: [] })
  })

  it('loads an album by its mb: key', async () => {
    const client = fakeClient()
    const res = await createCatalog({ client }).album('mb:abc')
    expect(client.getAlbum).toHaveBeenCalledWith('abc')
    expect(res.album.name).toBe('Blue Train')
  })

  it('keeps answers for the session, but not failures', async () => {
    let fail = true
    const client = fakeClient({ getLabelAlbums: vi.fn(async () => { if (fail) throw new Error('x'); return [] }) })
    const catalog = createCatalog({ client })
    await expect(catalog.label('Blue Note')).rejects.toThrow()
    fail = false
    await catalog.label('Blue Note')
    await catalog.label('Blue Note')
    expect(client.getLabelAlbums).toHaveBeenCalledTimes(2)
  })
})

describe('catalog.more: Library search beyond the library, from MusicBrainz (#397)', () => {
  it('has no service name, and answers albums, artists and labels', async () => {
    const client = fakeClient()
    const { more } = createCatalog({ client })
    expect(more.name).toBeNull()
    expect((await more.albums('coltrane')).map(a => a.name)).toEqual(['Blue Train', 'Duo', 'Other'])
    expect(await more.artists('coltrane')).toEqual([
      { id: 'mb:jc', name: 'John Coltrane', image_url: null },
      { id: 'mb:x', name: 'John Coltrane Jr', image_url: null },
    ])
    expect(await more.labels('blue')).toEqual([{ id: 'mb:bn', name: 'Blue Note' }])
    await more.labels('blue')
    expect(client.searchLabels).toHaveBeenCalledTimes(1)
  })
})
