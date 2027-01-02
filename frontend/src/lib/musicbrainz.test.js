import { describe, it, expect, vi } from 'vitest'
import {
  MB_BASE,
  BACKOFF_MS,
  CatalogBusyError,
  SupersededError,
  albumFromReleaseGroup,
  coverUrl,
  createMusicBrainz,
  isMbKey,
  mbKey,
  mbidFromKey,
  pickRelease,
  spotifyIdFromLinks,
  tracksFromRelease,
} from './musicbrainz'

// Shaped like real MusicBrainz ws/2 JSON (fmt=json).
const RG_SEARCH = {
  created: '2026-12-27T08:00:00.000Z',
  count: 2,
  offset: 0,
  'release-groups': [
    {
      id: 'f5093c06-23e3-404f-aeaa-40f72885ee3a',
      'type-id': 'f529b476-6e62-324f-b0aa-1f3e33d313fc',
      score: 100,
      'primary-type': 'Album',
      title: 'Blue Train',
      'first-release-date': '1958-01',
      'artist-credit': [
        { name: 'John Coltrane', artist: { id: 'b625448e-bf4a-41c3-a421-72ad46cdb831', name: 'John Coltrane', 'sort-name': 'Coltrane, John' } },
      ],
      releases: [{ id: 'r1', title: 'Blue Train', status: 'Official' }],
    },
    {
      id: '2c4c8e84-1c4d-4bb8-8c1c-2a3c2a7c0b11',
      score: 80,
      'primary-type': 'EP',
      'secondary-types': ['Live'],
      title: 'Duo',
      'artist-credit': [
        { name: 'A', joinphrase: ' & ', artist: { id: 'aaaa1111-0000-0000-0000-000000000001', name: 'A' } },
        { name: 'B', artist: { id: 'bbbb2222-0000-0000-0000-000000000002', name: 'B' } },
      ],
    },
  ],
}

const RG_LOOKUP = {
  id: 'f5093c06-23e3-404f-aeaa-40f72885ee3a',
  title: 'Blue Train',
  'primary-type': 'Album',
  'first-release-date': '1958-01',
  'artist-credit': RG_SEARCH['release-groups'][0]['artist-credit'],
  genres: [{ name: 'hard bop', count: 4 }, { name: 'jazz', count: 9 }],
  relations: [
    { type: 'streaming', url: { resource: 'https://open.spotify.com/album/1lZahjeu4AhPkg9JARZr5F' } },
    { type: 'free streaming', url: { resource: 'https://www.youtube.com/playlist?list=x' } },
    { type: 'discogs', url: { resource: 'https://www.discogs.com/master/1' } },
  ],
  releases: [
    { id: 'bootleg', status: 'Bootleg', date: '1957' },
    { id: 'reissue', status: 'Official', date: '1997-06-10' },
    { id: 'original', status: 'Official', date: '1958-01' },
    { id: 'undated', status: 'Official' },
  ],
}

const RELEASE_LOOKUP = {
  barcode: '724349532725',
  id: 'original',
  title: 'Blue Train',
  'label-info': [{ 'catalog-number': 'BLP 1577', label: { id: 'l1', name: 'Blue Note' } }],
  media: [
    {
      position: 1,
      format: '12" Vinyl',
      tracks: [
        { id: 't1', position: 1, number: 'A1', title: 'Blue Train', length: 643000, recording: { id: 'rec1', title: 'Blue Train' } },
        { id: 't2', position: 2, number: 'A2', title: 'Moment’s Notice', length: 549000, recording: { id: 'rec2', title: 'Moment’s Notice' } },
      ],
    },
    {
      position: 2,
      tracks: [
        { id: 't3', position: 1, number: 'B1', title: 'Locomotion', length: null, 'artist-credit': [{ name: 'Guest', artist: { id: 'g', name: 'Guest' } }], recording: { id: 'rec3' } },
      ],
    },
  ],
}

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

// A fake clock: sleep() advances it instantly and records the waits.
function fakeTime() {
  let t = 1_000_000
  const waits = []
  return {
    now: () => t,
    sleep: async ms => { waits.push(ms); t += ms },
    waits,
  }
}

function memoryStorage() {
  const m = new Map()
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: k => { m.delete(k) },
    _map: m,
  }
}

describe('album keys', () => {
  it('prefixes MusicBrainz ids and reads them back', () => {
    expect(mbKey('abc')).toBe('mb:abc')
    expect(isMbKey('mb:abc')).toBe(true)
    expect(isMbKey('1lZahjeu4AhPkg9JARZr5F')).toBe(false)
    expect(isMbKey(null)).toBe(false)
    expect(mbidFromKey('mb:abc')).toBe('abc')
    expect(mbidFromKey('1lZahjeu4AhPkg9JARZr5F')).toBe(null)
  })
})

describe('coverUrl', () => {
  it('points at the Cover Art Archive release-group front at a size', () => {
    expect(coverUrl('x')).toBe('https://coverartarchive.org/release-group/x/front-500')
    expect(coverUrl('x', 250)).toBe('https://coverartarchive.org/release-group/x/front-250')
  })
})

describe('albumFromReleaseGroup', () => {
  it("maps a release group to Bummer's album shape", () => {
    const a = albumFromReleaseGroup(RG_SEARCH['release-groups'][0])
    expect(a).toMatchObject({
      service_id: 'mb:f5093c06-23e3-404f-aeaa-40f72885ee3a',
      name: 'Blue Train',
      artists: [{ id: 'mb:b625448e-bf4a-41c3-a421-72ad46cdb831', name: 'John Coltrane' }],
      release_date: '1958-01',
      release_date_precision: 'month',
      album_type: 'album',
      image_url: 'https://coverartarchive.org/release-group/f5093c06-23e3-404f-aeaa-40f72885ee3a/front-500',
      source: 'musicbrainz',
    })
  })

  it('keeps every credited artist, and handles missing dates and types', () => {
    const a = albumFromReleaseGroup(RG_SEARCH['release-groups'][1])
    expect(a.artists.map(x => x.name)).toEqual(['A', 'B'])
    expect(a.release_date).toBe('')
    expect(a.release_date_precision).toBe(null)
    expect(a.album_type).toBe('ep')
  })

  it('takes genres by vote count and a label when given', () => {
    const a = albumFromReleaseGroup(RG_LOOKUP, { label: 'Blue Note', totalTracks: 3 })
    expect(a.genres).toEqual(['jazz', 'hard bop'])
    expect(a.label).toBe('Blue Note')
    expect(a.total_tracks).toBe(3)
  })
})

describe('pickRelease', () => {
  it('picks the earliest dated official release', () => {
    expect(pickRelease(RG_LOOKUP.releases).id).toBe('original')
  })
  it('falls back to any release when none is official', () => {
    expect(pickRelease([{ id: 'b', status: 'Bootleg' }]).id).toBe('b')
    expect(pickRelease([])).toBe(null)
    expect(pickRelease(undefined)).toBe(null)
  })
})

describe('tracksFromRelease', () => {
  it('flattens media into numbered tracks', () => {
    const tracks = tracksFromRelease(RELEASE_LOOKUP, ['John Coltrane'])
    expect(tracks).toEqual([
      { service_id: 'mb:t1', track_number: 1, disc_number: 1, name: 'Blue Train', duration_ms: 643000, artists: ['John Coltrane'] },
      { service_id: 'mb:t2', track_number: 2, disc_number: 1, name: 'Moment’s Notice', duration_ms: 549000, artists: ['John Coltrane'] },
      { service_id: 'mb:t3', track_number: 1, disc_number: 2, name: 'Locomotion', duration_ms: null, artists: ['Guest'] },
    ])
  })
})

describe('createMusicBrainz', () => {
  function setup(responder, opts = {}) {
    const time = fakeTime()
    const calls = []
    const fetch = vi.fn(async url => {
      calls.push({ url: String(url), at: time.now() })
      return responder(String(url), calls.length)
    })
    const storage = memoryStorage()
    const mb = createMusicBrainz({ fetch, now: time.now, sleep: time.sleep, storage, ...opts })
    return { mb, fetch, calls, time, storage }
  }

  it('searches release groups with a Lucene query and maps the results', async () => {
    const { mb, calls } = setup(() => jsonResponse(RG_SEARCH))
    const albums = await mb.searchAlbums('blue train')
    expect(albums.map(a => a.name)).toEqual(['Blue Train', 'Duo'])
    const url = new URL(calls[0].url)
    expect(url.origin + url.pathname).toBe(`${MB_BASE}/release-group`)
    expect(url.searchParams.get('fmt')).toBe('json')
    expect(url.searchParams.get('query')).toContain('blue train')
    expect(url.searchParams.get('query')).toContain('primarytype:album')
  })

  it('escapes Lucene special characters in the typed text', async () => {
    const { mb, calls } = setup(() => jsonResponse(RG_SEARCH))
    await mb.searchAlbums('AC/DC: back (in) black')
    const q = new URL(calls[0].url).searchParams.get('query')
    expect(q).toContain('AC\\/DC\\: back \\(in\\) black')
  })

  it('returns nothing for blank or one-letter searches without asking', async () => {
    const { mb, fetch } = setup(() => jsonResponse(RG_SEARCH))
    expect(await mb.searchAlbums(' ')).toEqual([])
    expect(await mb.searchAlbums('a')).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('spaces requests at least 1.1 s apart, one at a time', async () => {
    const { mb, calls } = setup(() => jsonResponse(RG_SEARCH))
    await mb.searchArtists('coltrane')
    await mb.searchLabels('blue note')
    await mb.getArtistAlbums('b625448e-bf4a-41c3-a421-72ad46cdb831')
    expect(calls).toHaveLength(3)
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(1100)
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(1100)
  })

  it('drops an older search still waiting when a newer one comes in', async () => {
    const { mb, calls } = setup(url => jsonResponse(url.includes('artist') ? { artists: [] } : RG_SEARCH))
    // First call goes out at once; the next two wait their turn.
    const first = mb.searchArtists('col')
    const older = mb.searchAlbums('blue')
    const newer = mb.searchAlbums('blue train')
    await first
    await expect(older).rejects.toBeInstanceOf(SupersededError)
    await expect(newer).resolves.toHaveLength(2)
    expect(calls.filter(c => c.url.includes('release-group'))).toHaveLength(1)
  })

  it('caches the same request for the session', async () => {
    const { mb, fetch } = setup(() => jsonResponse(RG_SEARCH))
    await mb.searchAlbums('blue train')
    await mb.searchAlbums('blue train')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('keeps retrying a busy MusicBrainz for about 25 s, then gives up with CatalogBusyError', async () => {
    const { mb, fetch, time } = setup(() => jsonResponse({}, 503))
    await expect(mb.searchAlbums('blue train')).rejects.toBeInstanceOf(CatalogBusyError)
    expect(fetch).toHaveBeenCalledTimes(BACKOFF_MS.length + 1)
    const waited = BACKOFF_MS.reduce((a, b) => a + b, 0)
    expect(waited).toBeGreaterThanOrEqual(20000)
    expect(waited).toBeLessThanOrEqual(30000)
    expect(time.waits).toEqual(expect.arrayContaining(BACKOFF_MS))
  })

  it('waits at least as long as Retry-After asks', async () => {
    const busy = { ...jsonResponse({}, 503), headers: { get: h => (h.toLowerCase() === 'retry-after' ? '7' : null) } }
    const { mb, time } = setup((url, n) => (n === 1 ? busy : jsonResponse(RG_SEARCH)))
    await expect(mb.searchAlbums('blue train')).resolves.toHaveLength(2)
    expect(time.waits).toContain(7000)
  })

  it('gets through when MusicBrainz answers busy several times in a row', async () => {
    const { mb } = setup((url, n) => (n <= 6 ? jsonResponse({}, 503) : jsonResponse(RG_SEARCH)))
    await expect(mb.searchAlbums('blue train')).resolves.toHaveLength(2)
  })

  it('recovers when a retry succeeds', async () => {
    const { mb } = setup((url, n) => (n === 1 ? jsonResponse({}, 503) : jsonResponse(RG_SEARCH)))
    await expect(mb.searchAlbums('blue train')).resolves.toHaveLength(2)
  })

  it('throws on other HTTP errors without retrying', async () => {
    const { mb, fetch } = setup(() => jsonResponse({ error: 'Not Found' }, 404))
    await expect(mb.getAlbum('nope')).rejects.toThrow(/404/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('is still usable after a failure', async () => {
    const { mb } = setup((url, n) => (n === 1 ? jsonResponse({}, 404) : jsonResponse(RG_SEARCH)))
    await expect(mb.searchLabels('x y')).rejects.toThrow()
    await expect(mb.searchAlbums('blue train')).resolves.toHaveLength(2)
  })

  it('getAlbum loads the release group, then its earliest official release', async () => {
    const { mb, calls } = setup(url => jsonResponse(url.includes('/release-group/') ? RG_LOOKUP : RELEASE_LOOKUP))
    const res = await mb.getAlbum('f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(calls[0].url).toContain('/release-group/f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(new URL(calls[0].url).searchParams.get('inc')).toBe('artist-credits+releases+genres+url-rels')
    expect(calls[1].url).toContain('/release/original')
    expect(new URL(calls[1].url).searchParams.get('inc')).toBe('recordings+labels+artist-credits')
    expect(res.album).toMatchObject({ name: 'Blue Train', label: 'Blue Note', total_tracks: 3, genres: ['jazz', 'hard bop'] })
    expect(res.tracks).toHaveLength(3)
    // Hints for finding it in Spotify (#397).
    expect(res.barcode).toBe('724349532725')
    expect(spotifyIdFromLinks(res.links)).toBe('1lZahjeu4AhPkg9JARZr5F')
    expect(res.links).toEqual([
      { service: 'spotify', url: 'https://open.spotify.com/album/1lZahjeu4AhPkg9JARZr5F' },
      { service: 'youtube', url: 'https://www.youtube.com/playlist?list=x' },
    ])
  })

  it('getAlbum keeps the answer for 30 days in storage', async () => {
    const { mb, fetch, storage, time } = setup(url => jsonResponse(url.includes('/release-group/') ? RG_LOOKUP : RELEASE_LOOKUP))
    await mb.getAlbum('f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(fetch).toHaveBeenCalledTimes(2)
    // A fresh client (new session) with the same storage asks nothing.
    const again = createMusicBrainz({ fetch, now: time.now, sleep: time.sleep, storage })
    await again.getAlbum('f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(fetch).toHaveBeenCalledTimes(2)
    // After 30 days it asks again.
    await time.sleep(31 * 24 * 3600 * 1000)
    const later = createMusicBrainz({ fetch, now: time.now, sleep: time.sleep, storage })
    await later.getAlbum('f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('getAlbum still answers when the release group has no releases', async () => {
    const { mb, fetch } = setup(() => jsonResponse({ ...RG_LOOKUP, releases: [] }))
    const res = await mb.getAlbum('f5093c06-23e3-404f-aeaa-40f72885ee3a')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(res.tracks).toEqual([])
    expect(res.album.name).toBe('Blue Train')
  })

  it('getArtistAlbums browses albums and EPs by the artist, a page at a time', async () => {
    const { mb, calls } = setup(() => jsonResponse({ 'release-groups': RG_SEARCH['release-groups'], 'release-group-count': 250 }))
    const page = await mb.getArtistAlbums('b625448e-bf4a-41c3-a421-72ad46cdb831')
    const url = new URL(calls[0].url)
    expect(url.pathname).toBe('/ws/2/release-group')
    expect(url.searchParams.get('artist')).toBe('b625448e-bf4a-41c3-a421-72ad46cdb831')
    expect(url.searchParams.get('type')).toBe('album|ep')
    expect(url.searchParams.get('offset')).toBe('0')
    expect(page.albums).toHaveLength(2)
    // 2 of 250 seen: the next page starts at 2.
    expect(page.next).toBe(2)
    await mb.getArtistAlbums('b625448e-bf4a-41c3-a421-72ad46cdb831', { offset: 2 })
    expect(new URL(calls[1].url).searchParams.get('offset')).toBe('2')
  })

  it('getArtistAlbums has no next page once the count is reached', async () => {
    const { mb } = setup(() => jsonResponse({ 'release-groups': RG_SEARCH['release-groups'], 'release-group-count': 2 }))
    expect((await mb.getArtistAlbums('x')).next).toBeNull()
  })

  it('searchArtists and searchLabels map to id and name', async () => {
    const { mb } = setup(url => jsonResponse(url.includes('/artist')
      ? { artists: [{ id: 'x', name: 'John Coltrane', disambiguation: 'jazz saxophonist' }] }
      : { labels: [{ id: 'l1', name: 'Blue Note', country: 'US' }] }))
    expect(await mb.searchArtists('coltrane')).toEqual([{ id: 'mb:x', name: 'John Coltrane', disambiguation: 'jazz saxophonist' }])
    expect(await mb.searchLabels('blue note')).toEqual([{ id: 'mb:l1', name: 'Blue Note', disambiguation: '' }])
  })

  it('getLabelAlbums groups a label\'s releases into albums and EPs, once each', async () => {
    const rg = (id, type, title) => ({ id, 'primary-type': type, title, 'first-release-date': '1960' })
    const { mb, calls } = setup(() => jsonResponse({
      releases: [
        { id: 'r1', 'release-group': rg('g1', 'Album', 'Blue Train'), 'artist-credit': [{ name: 'John Coltrane', artist: { id: 'a' } }] },
        { id: 'r2', 'release-group': rg('g1', 'Album', 'Blue Train') },
        { id: 'r3', 'release-group': rg('g2', 'Single', 'A single') },
        { id: 'r4', 'release-group': rg('g3', 'EP', 'An EP') },
      ],
    }))
    const { albums, next } = await mb.getLabelAlbums('l1')
    expect(new URL(calls[0].url).searchParams.get('label')).toBe('l1')
    expect(albums.map(a => a.name)).toEqual(['Blue Train', 'An EP'])
    expect(albums[0].artists).toEqual([{ id: 'mb:a', name: 'John Coltrane' }])
    expect(next).toBeNull()
  })

  it('getLabelAlbums pages through releases by offset, counting releases', async () => {
    const rel = i => ({ id: `r${i}`, 'release-group': { id: `g${i}`, 'primary-type': 'Album', title: `T${i}` } })
    const { mb, calls } = setup(() => jsonResponse({ releases: [rel(1), rel(2), rel(3)], 'release-count': 240 }))
    const first = await mb.getLabelAlbums('l1')
    expect(first.next).toBe(3)
    await mb.getLabelAlbums('l1', { offset: 3 })
    expect(new URL(calls[1].url).searchParams.get('offset')).toBe('3')
    expect(new URL(calls[1].url).searchParams.get('limit')).toBe('100')
  })

  it('labelIdsForArtists finds which labels released the artists\' records', async () => {
    const { mb, calls } = setup(() => jsonResponse({ releases: [
      { id: 'r1', 'label-info': [{ label: { id: 'l2', name: 'Parlophone' } }] },
      { id: 'r2', 'label-info': [{ label: { id: 'l2', name: 'Parlophone' } }, { label: { id: 'l9', name: 'EMI' } }] },
    ] }))
    const ids = await mb.labelIdsForArtists('Parlophone', ['Radiohead', 'Coldplay'])
    const q = new URL(calls[0].url).searchParams.get('query')
    expect(new URL(calls[0].url).pathname).toBe('/ws/2/release')
    expect(q).toContain('label:"Parlophone"')
    expect(q).toContain('artist:"Radiohead"')
    expect(q).toContain('artist:"Coldplay"')
    expect(ids).toEqual(['mb:l2', 'mb:l9'])
  })
})
