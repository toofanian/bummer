import { buildDecadeBins } from '../lib/builtInCollections'
import { builtInFilters } from '../lib/libraryFilter'
import { describe, it, expect, beforeEach } from 'vitest'
import { createDemoBackend } from './backend'

const NOW = new Date('2026-12-14T12:00:00Z').getTime()

function memoryStorage() {
  const m = new Map()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

let clock
let storage
let backend
const call = (method, path, body) => backend.handle(method, path, body)

beforeEach(() => {
  clock = NOW
  storage = memoryStorage()
  backend = createDemoBackend({ storage, now: () => clock })
})

describe('auth', () => {
  it('reports stored Spotify credentials so onboarding is skipped', () => {
    expect(call('GET', '/auth/spotify-status')).toEqual({
      status: 200,
      body: { has_credentials: true, client_id: 'demo-client-id' },
    })
  })

  it('hands out a fake Spotify access token', () => {
    const res = call('POST', '/auth/refresh-spotify-token')
    expect(res.status).toBe(200)
    expect(res.body.access_token).toMatch(/^demo-/)
    expect(new Date(res.body.expires_at).getTime()).toBeGreaterThan(NOW)
  })

  it('reports Apple Music as not connected', () => {
    expect(call('GET', '/auth/apple-music/status').body).toEqual({ has_credentials: false })
  })
})

describe('startup', () => {
  it('answers everything the app loads on open, as the separate routes do', () => {
    const body = call('GET', '/startup').body
    expect(body.library).toEqual(call('GET', '/library/albums').body)
    expect(body.collections).toEqual(call('GET', '/collections').body)
    expect(body.album_index).toEqual(call('GET', '/collections/album-index').body.collections)
    expect(body.collection_folders).toEqual(call('GET', '/collection-folders').body)
    expect(body.folders).toEqual(call('GET', '/folders').body)
    expect(body.label_aliases).toEqual(call('GET', '/labels/aliases').body.aliases)
    expect(body.listen_counts).toEqual(call('GET', '/library/listen-counts').body.counts)
    expect(body.library.albums.length).toBeGreaterThan(0)
  })
})

describe('albums saved from the catalogue (#397)', () => {
  const ALBUM = {
    service_id: 'mb:f5093c06-23e3-404f-aeaa-40f72885ee3a',
    name: 'Blue Train',
    artists: [{ id: 'mb:a', name: 'John Coltrane' }],
    image_url: 'https://coverartarchive.org/release-group/f5093c06-23e3-404f-aeaa-40f72885ee3a/front-500',
  }

  it('starts with none', () => {
    expect(call('GET', '/startup').body.saved_albums).toEqual([])
  })

  it('saves one, newest first, and keeps the first save time', () => {
    const first = call('POST', '/library/albums', { album: ALBUM })
    expect(first.status).toBe(200)
    expect(first.body.album).toMatchObject({ service_id: ALBUM.service_id, source: 'musicbrainz', added_at: new Date(NOW).toISOString() })
    clock += 60000
    call('POST', '/library/albums', { album: { ...ALBUM, service_id: 'mb:other', name: 'Other' } })
    call('POST', '/library/albums', { album: ALBUM })
    const saved = call('GET', '/startup').body.saved_albums
    expect(saved.map(a => a.service_id)).toEqual([ALBUM.service_id, 'mb:other'])
    expect(saved[0].added_at).toBe(new Date(NOW).toISOString())
  })

  it('refuses albums that are not from the catalogue', () => {
    expect(call('POST', '/library/albums', { album: { ...ALBUM, service_id: 'spotify1' } }).status).toBe(422)
  })

  it('removes one', () => {
    call('POST', '/library/albums', { album: ALBUM })
    expect(call('DELETE', `/library/albums/${ALBUM.service_id}`).body).toEqual({ removed: true })
    expect(call('GET', '/startup').body.saved_albums).toEqual([])
    expect(call('DELETE', `/library/albums/${ALBUM.service_id}`).body).toEqual({ removed: false })
  })

  it('keeps them across reloads', () => {
    call('POST', '/library/albums', { album: ALBUM })
    const again = createDemoBackend({ storage, now: () => clock })
    expect(again.handle('GET', '/startup').body.saved_albums).toHaveLength(1)
  })
})

describe('library', () => {
  it('returns the cached library with artists as {name, id}', () => {
    const res = call('GET', '/library/albums')
    expect(res.body.albums.length).toBeGreaterThanOrEqual(120)
    expect(res.body.total).toBe(res.body.albums.length)
    expect(res.body.albums[0].artists[0]).toEqual({ name: expect.any(String), id: expect.any(String) })
  })

  it('syncs in pages of 50 until done', () => {
    const total = call('GET', '/library/albums').body.total
    let offset = 0
    let all = []
    let page
    do {
      page = call('POST', '/library/sync', { offset }).body
      all = all.concat(page.albums)
      offset = page.next_offset
    } while (!page.done)
    expect(all.length).toBe(total)
    expect(page.spotify_total).toBe(total)
    expect(call('POST', '/library/sync', { offset: 7 }).status).toBe(400)
    expect(call('POST', '/library/sync-complete', { albums: all }).body).toEqual({ total, joined: [] })
  })

  it('reads the library in pages (#544)', () => {
    const all = call('GET', '/library/albums').body
    const page = call('GET', '/library/albums?offset=2&limit=3').body
    expect(page.albums.map(a => a.service_id)).toEqual(all.albums.slice(2, 5).map(a => a.service_id))
    expect(page.total).toBe(all.total)
  })

  it('leaves a big library out of /startup (#544)', () => {
    backend.limits.startupMaxAlbums = 3
    const lib = call('GET', '/startup').body.library
    expect(lib.albums).toBeNull()
    expect(lib.paged).toBe(true)
    expect(lib.total).toBe(call('GET', '/library/albums').body.total)
  })

  it('commits a sync sent in chunks only when every chunk arrived (#544)', () => {
    const all = call('GET', '/library/albums').body.albums
    const id = 'sync-1'
    expect(call('POST', '/library/sync-chunk', { sync_id: id, index: 0, albums: all.slice(0, 50) }).status).toBe(200)
    expect(call('POST', '/library/sync-complete', { sync_id: id, chunks: 2 }).status).toBe(409)
    call('POST', '/library/sync-chunk', { sync_id: id, index: 1, albums: all.slice(50) })
    const res = call('POST', '/library/sync-complete', { sync_id: id, chunks: 2, expected_total: all.length })
    expect(res.status).toBe(200)
    expect(res.body.total).toBe(all.length)
    // The staged chunks are used up.
    expect(call('POST', '/library/sync-complete', { sync_id: id, chunks: 2 }).status).toBe(409)
  })

  it('lists album tracks', () => {
    const album = call('GET', '/library/albums').body.albums[0]
    const res = call('GET', `/library/albums/${album.service_id}/tracks`)
    expect(res.body.tracks).toHaveLength(album.total_tracks)
    expect(res.body.tracks[0]).toEqual({
      service_id: expect.any(String),
      track_number: 1,
      name: expect.any(String),
      duration: expect.stringMatching(/^\d+:\d\d$/),
      duration_ms: expect.any(Number),
      artists: expect.any(Array),
    })
    expect(call('GET', '/library/albums/nope/tracks').status).toBe(404)
  })

  it('returns album play stats for the album page', () => {
    const counts = call('GET', '/library/listen-counts').body.counts
    const [playedId, count] = Object.entries(counts)[0]
    const stats = call('GET', `/library/albums/${playedId}/stats`).body
    expect(stats.play_count).toBe(count)
    expect(stats.last_played_at).toEqual(expect.any(String))
    const unplayed = call('GET', '/library/albums').body.albums.find(a => !counts[a.service_id])
    expect(call('GET', `/library/albums/${unplayed.service_id}/stats`).body).toEqual({ play_count: 0, last_played_at: null })
  })

  it('albums carry the album page fields', () => {
    const album = call('GET', '/library/albums').body.albums[0]
    expect(['year', 'month', 'day']).toContain(album.release_date_precision)
    expect(['album', 'single']).toContain(album.album_type)
    expect(album.copyright === null || typeof album.copyright === 'string').toBe(true)
  })

  it('counts listens from play history', () => {
    const counts = call('GET', '/library/listen-counts').body.counts
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBeGreaterThan(40)
  })

  it('returns artist genres for every library artist, enough for many genre chips', () => {
    const genres = call('GET', '/library/artist-genres').body.artist_genres
    const albums = call('GET', '/library/albums').body.albums
    const names = new Set(albums.flatMap(a => a.artists.map(x => (typeof x === 'string' ? x : x.name))))
    expect(Object.keys(genres).sort()).toEqual([...names].sort())
    const chips = builtInFilters(albums.map(a => ({ ...a, artists: a.artists.map(x => x.name ?? x) })), genres).genres
    console.log('DEMO CHIPS', chips.map(c => `${c.name} ${c.count}`).join(', '))
    expect(chips.length).toBeGreaterThanOrEqual(15)
    expect(Object.values(genres).some(g => g.length === 0)).toBe(true)
  })

  it('has albums across enough decades for the Decades view', () => {
    const albums = call('GET', '/library/albums').body.albums
    expect(buildDecadeBins(albums).length).toBeGreaterThanOrEqual(3)
  })

  it('returns label logos for the labels asked, some missing', () => {
    const labels = ['Blue Lantern', 'Gravel Pit Records', 'Driftwood Records', 'Subframe', 'Copperleaf', 'Tideline', 'Kitchen Table Tapes']
      .map(name => ({ key: name.toLowerCase(), name }))
    const res = call('POST', '/library/label-logos', { labels })
    expect(res.status).toBe(200)
    expect(res.body.pending).toBe(0)
    const logos = res.body.label_logos
    expect(Object.keys(logos).sort()).toEqual(labels.map(l => l.key).sort())
    const found = Object.values(logos).filter(Boolean)
    expect(found.length).toBeGreaterThan(0)
    expect(found.length).toBeLessThan(labels.length)
    expect(found[0]).toEqual({ url: expect.stringMatching(/^data:image\/svg\+xml/), dark: expect.any(Boolean) })
  })

  it('caches looked-up label logos and sends them on startup, like the server', () => {
    expect(call('GET', '/startup').body.label_logos).toEqual({})
    const labels = [{ key: 'copperleaf', name: 'Copperleaf' }, { key: 'blue lantern', name: 'Blue Lantern' }]
    const answers = call('POST', '/library/label-logos', { labels }).body.label_logos
    expect(call('GET', '/startup').body.label_logos).toEqual(answers)
    // Kept across a reload of the demo.
    const reloaded = createDemoBackend({ storage, now: () => clock })
    expect(reloaded.handle('GET', '/startup').body.label_logos).toEqual(answers)
  })

  it('returns artist images', () => {
    const images = call('GET', '/library/artist-images').body.artist_images
    expect(Object.keys(images).length).toBeGreaterThan(30)
  })
})

describe('collections', () => {
  it('lists collections with album counts in position order', () => {
    const cols = call('GET', '/collections').body
    expect(cols.length).toBeGreaterThanOrEqual(20)
    expect(cols.map(c => c.position)).toEqual([...cols.map(c => c.position)].sort((a, b) => a - b))
    expect(cols[0]).toEqual(expect.objectContaining({ id: expect.any(String), name: expect.any(String), album_count: expect.any(Number) }))
  })

  it('builds the album index with up to four covers', () => {
    const { collections } = call('GET', '/collections/album-index').body
    const cols = call('GET', '/collections').body
    for (const c of cols) {
      expect(collections[c.id].album_ids).toHaveLength(c.album_count)
      expect(collections[c.id].covers.length).toBeLessThanOrEqual(4)
    }
  })

  it('creates, renames, describes, fills, reorders and deletes a collection', () => {
    const created = call('POST', '/collections', { name: 'New one' })
    expect(created.status).toBe(201)
    const id = created.body.id
    expect(call('PATCH', `/collections/${id}`, { name: 'Renamed' }).body.name).toBe('Renamed')
    expect(call('PUT', `/collections/${id}/description`, { description: 'Hi' }).body.description).toBe('Hi')

    const [a, b, c] = call('GET', '/library/albums').body.albums
    expect(call('POST', `/collections/${id}/albums`, { service_id: a.service_id }).status).toBe(201)
    expect(call('POST', `/collections/${id}/albums/bulk`, { service_ids: [a.service_id, b.service_id, c.service_id] }).body)
      .toEqual({ added: 3, album_count: 3 })
    call('PUT', `/collections/${id}/albums/reorder`, { album_ids: [c.service_id, a.service_id, b.service_id] })
    const albums = call('GET', `/collections/${id}/albums`).body.albums
    expect(albums.map(x => x.service_id)).toEqual([c.service_id, a.service_id, b.service_id])
    expect(typeof albums[0].artists[0]).toBe('string')

    call('DELETE', `/collections/${id}/albums/${a.service_id}`)
    expect(call('GET', `/collections/${id}/albums`).body.albums).toHaveLength(2)

    const ids = call('GET', '/collections').body.map(x => x.id)
    call('PUT', '/collections/reorder', { collection_ids: [id, ...ids.filter(x => x !== id)] })
    expect(call('GET', '/collections').body[0].id).toBe(id)

    expect(call('DELETE', `/collections/${id}`).body).toEqual({ deleted: true })
    expect(call('GET', '/collections').body.some(x => x.id === id)).toBe(false)
  })

  it('sets and reads a collection\'s folders', () => {
    const col = call('GET', '/collections').body[0]
    const [t1, t2] = call('GET', '/folders').body
    call('PUT', `/collections/${col.id}/folders`, { folder_ids: [t1.id, t2.id] })
    expect(backend.collectionTags().some(r => r.collection_id === col.id && r.tag_id === t2.id)).toBe(true)
  })

  it('serves every collection\'s folder ids from GET /collection-folders', () => {
    const col = call('GET', '/collections').body[0]
    const [t1, t2] = call('GET', '/folders').body
    call('PUT', `/collections/${col.id}/folders`, { folder_ids: [t1.id, t2.id] })
    const res = call('GET', '/collection-folders')
    expect(res.status).toBe(200)
    expect([...res.body[col.id]].sort()).toEqual([t1.id, t2.id].sort())
    const expected = {}
    for (const r of backend.collectionTags()) (expected[r.collection_id] ||= []).push(r.tag_id)
    expect(res.body).toEqual(expected)
  })
})

describe('tags (folders)', () => {
  it('creates nested folders and rejects duplicate names at one level', () => {
    const parent = call('POST', '/folders', { name: 'Top' }).body
    const child = call('POST', '/folders', { name: 'Child', parent_tag_id: parent.id })
    expect(child.status).toBe(201)
    expect(child.body.parent_tag_id).toBe(parent.id)
    expect(child.body.position).toBe(0)
    expect(call('POST', '/folders', { name: 'Child', parent_tag_id: parent.id }).status).toBe(409)
  })

  it('deleting a folder deletes its subfolders and their collection links', () => {
    const parent = call('POST', '/folders', { name: 'Top' }).body
    const child = call('POST', '/folders', { name: 'Child', parent_tag_id: parent.id }).body
    const col = call('GET', '/collections').body[0]
    call('PUT', `/collections/${col.id}/folders`, { folder_ids: [child.id] })
    expect(call('DELETE', `/folders/${parent.id}`).status).toBe(204)
    const ids = call('GET', '/folders').body.map(t => t.id)
    expect(ids).not.toContain(parent.id)
    expect(ids).not.toContain(child.id)
    expect(backend.collectionTags().some(r => r.tag_id === child.id)).toBe(false)
    expect(call('DELETE', `/folders/${parent.id}`).status).toBe(404)
  })

  it('renames, moves and reorders folders', () => {
    const a = call('POST', '/folders', { name: 'A' }).body
    const b = call('POST', '/folders', { name: 'B' }).body
    expect(call('PATCH', `/folders/${a.id}`, { name: 'A2' }).body.name).toBe('A2')
    expect(call('PUT', `/folders/${b.id}/move`, { parent_tag_id: a.id, position: 0 }).body.parent_tag_id).toBe(a.id)
    const c = call('POST', '/folders', { name: 'C', parent_tag_id: a.id }).body
    call('PUT', '/folders/reorder', { parent_tag_id: a.id, folder_ids: [c.id, b.id] })
    const tags = call('GET', '/folders').body
    expect(tags.find(t => t.id === c.id).position).toBe(0)
    expect(tags.find(t => t.id === b.id).position).toBe(1)
  })
})

describe('label aliases', () => {
  it('starts with a seeded alias and supports set and delete', () => {
    const start = call('GET', '/labels/aliases').body.aliases
    expect(Object.keys(start).length).toBeGreaterThan(0)
    const key = 'blue lantern / tideline'
    expect(call('PUT', `/labels/aliases/${encodeURIComponent(key)}`, { canonical: 'Blue Lantern' }).body)
      .toEqual({ raw_key: key, canonical: 'Blue Lantern' })
    expect(call('GET', '/labels/aliases').body.aliases[key]).toBe('Blue Lantern')
    expect(call('DELETE', `/labels/aliases/${encodeURIComponent(key)}`).body).toEqual({ deleted: true })
    expect(call('DELETE', `/labels/aliases/${encodeURIComponent(key)}`).status).toBe(404)
  })
})

describe('home and digest', () => {
  it('returns the four home rows', () => {
    const body = call('GET', '/home').body
    expect(Object.keys(body).sort()).toEqual(['recently_added', 'recently_played', 'recommended', 'rediscover'])
    expect(body.recently_played.length).toBeGreaterThan(5)
    expect(body.recently_added.length).toBeGreaterThan(5)
  })

  it('logs a play', () => {
    const album = call('GET', '/library/albums').body.albums.at(-1)
    expect(call('POST', '/home/history/log', { album_id: album.service_id }).status).toBe(204)
    expect(call('GET', '/home').body.recently_played[0].service_id).toBe(album.service_id)
  })

  it('counts an album play once three tracks in a row played through (#419)', () => {
    const album = call('GET', '/library/albums').body.albums.at(-1)
    backend.simulateListen(album.service_id, 2)
    expect(call('POST', '/home/history/sync').body).toEqual({ logged: 0 })
    backend.simulateListen(album.service_id, 3)
    expect(call('POST', '/home/history/sync').body).toEqual({ logged: 1 })
    expect(call('GET', '/home').body.recently_played[0].service_id).toBe(album.service_id)
    expect(call('POST', '/home/history/sync').body).toEqual({ logged: 0 })
  })

  it('returns 30 days of history grouped by day', () => {
    const { days } = call('GET', '/digest/history').body
    expect(days.length).toBeGreaterThan(10)
    expect(days[0].plays[0].album.artists.every(a => typeof a === 'string')).toBe(true)
  })

  it('shows one untracked gap between two plays (#424)', () => {
    const { days, gaps } = call('GET', '/digest/history').body
    expect(gaps).toHaveLength(1)
    const times = days.flatMap(d => d.plays.map(p => Date.parse(p.played_at)))
    const [start, end] = [Date.parse(gaps[0].start), Date.parse(gaps[0].end)]
    expect(end).toBeGreaterThan(start)
    expect(times.some(t => t > start && t < end)).toBe(false)
    expect(times.some(t => t >= end)).toBe(true)
    expect(times.some(t => t <= start)).toBe(true)
  })

  it('returns stats', () => {
    const body = call('GET', '/digest/stats').body
    expect(body.period_days).toBe(30)
    expect(body.top_albums.length).toBe(10)
    expect(body.top_artists.length).toBeGreaterThan(0)
    expect(body.top_albums[0].play_count).toBeGreaterThanOrEqual(body.top_albums[9].play_count)
  })

  it('returns a changelog with added, removed and bounced events', () => {
    const types = new Set(call('GET', '/digest/changelog').body.days.flatMap(d => d.events.map(e => e.type)))
    expect(types).toEqual(new Set(['added', 'removed', 'bounced']))
  })
})

describe('playback', () => {
  it('starts with something playing and advances the progress with the clock', () => {
    const s1 = call('GET', '/playback/state').body
    expect(s1.is_playing).toBe(true)
    expect(s1.track.album_service_id).toBeTruthy()
    expect(s1.device.name).toBe('Demo MacBook Pro')
    clock += 5000
    expect(call('GET', '/playback/state').body.track.progress_ms).toBe(s1.track.progress_ms + 5000)
  })

  it('pauses, plays an album, skips and seeks', () => {
    call('PUT', '/playback/pause')
    expect(call('GET', '/playback/state').body.is_playing).toBe(false)

    const album = call('GET', '/library/albums').body.albums[5]
    expect(call('PUT', '/playback/play', { context_uri: `spotify:album:${album.service_id}` }).status).toBe(204)
    let s = call('GET', '/playback/state').body
    expect(s.is_playing).toBe(true)
    expect(s.track.album_service_id).toBe(album.service_id)
    const first = s.track.name

    call('POST', '/playback/next')
    s = call('GET', '/playback/state').body
    expect(s.track.progress_ms).toBe(0)
    call('POST', '/playback/previous')
    expect(call('GET', '/playback/state').body.track.name).toBe(first)

    call('PUT', '/playback/seek', { position_ms: 30000 })
    expect(call('GET', '/playback/state').body.track.progress_ms).toBe(30000)
  })

  it('plays a single track', () => {
    const album = call('GET', '/library/albums').body.albums[3]
    const tracks = call('GET', `/library/albums/${album.service_id}/tracks`).body.tracks
    const t = tracks[tracks.length - 1]
    call('PUT', '/playback/play', { track_uri: `spotify:track:${t.service_id}` })
    expect(call('GET', '/playback/state').body.track.name).toBe(t.name)
  })

  it('moves on to the next track when one ends', () => {
    const s1 = call('GET', '/playback/state').body
    clock += s1.track.duration_ms - s1.track.progress_ms + 1000
    const s2 = call('GET', '/playback/state').body
    expect(s2.track.progress_ms).toBe(1000)
  })

  it('lists devices, transfers, and refuses the restricted one', () => {
    const devices = call('GET', '/playback/devices').body
    expect(devices.find(d => d.is_active).id).toBe('demo-macbook')
    call('PUT', '/playback/transfer', { device_id: 'demo-iphone' })
    expect(call('GET', '/playback/state').body.device.name).toBe('Demo iPhone')
    expect(call('PUT', '/playback/transfer', { device_id: 'demo-speaker' })).toEqual({ status: 409, body: { detail: 'restricted_device' } })
  })

  it('sets the volume and returns the queue', () => {
    call('PUT', '/playback/volume', { volume_percent: 20 })
    expect(call('GET', '/playback/state').body.device.volume_percent).toBe(20)
    const q = call('GET', '/playback/queue').body
    expect(q.currently_playing.name).toBeTruthy()
    expect(q.queue.length).toBeGreaterThan(0)
  })

  it('needs a device after the user stops everything', () => {
    backend.state.playback.device_id = null
    expect(call('PUT', '/playback/play', { context_uri: 'spotify:album:x' })).toEqual({ status: 409, body: { detail: 'no_device' } })
  })
})

describe('persistence and misc', () => {
  it('keeps changes across reloads and resets on demand', () => {
    const created = call('POST', '/collections', { name: 'Persisted' }).body
    const reloaded = createDemoBackend({ storage, now: () => clock })
    expect(reloaded.handle('GET', '/collections').body.some(c => c.id === created.id)).toBe(true)
    reloaded.reset()
    expect(reloaded.handle('GET', '/collections').body.some(c => c.id === created.id)).toBe(false)
  })

  it('answers unknown routes with 404', () => {
    expect(call('GET', '/nope').status).toBe(404)
  })

  it('exports the library as one JSON file like the real backend (#442)', () => {
    const res = call('GET', '/export')
    expect(res.status).toBe(200)
    const data = res.body
    expect(data.format).toBe('bummer-library-export')
    expect(data.version).toBe(2)
    expect(data.counts.albums).toBe(data.albums.length)
    expect(data.albums.length).toBeGreaterThan(0)
    expect(Object.keys(data.albums[0])).toEqual(['title', 'artists', 'release_date', 'added_at', 'label', 'rotation', 'tier', 'tags', 'spotify_id', 'spotify_url'])
    expect(data.albums.some(a => a.tags.length > 0)).toBe(true)
    expect(data.tags.length).toBeGreaterThan(0)
    expect(data.tags[0]).toHaveProperty('album_spotify_ids')
    const nested = data.folders.find(f => f.parent_path)
    if (nested) expect(nested.path).toBe(`${nested.parent_path} / ${nested.name}`)
  })

  it('reports health', () => {
    expect(call('GET', '/health').body.status).toBe('ok')
  })

  it('answers release notes (#382)', () => {
    const { releases, roadmap } = call('GET', '/release-notes').body
    expect(roadmap[0]).toEqual(expect.objectContaining({ title: expect.any(String), items: expect.any(Array) }))
    expect(releases.length).toBeGreaterThan(0)
    // An older major version, so the demo shows the folded group too.
    expect(releases.some(r => r.version.startsWith('v0.'))).toBe(true)
    expect(roadmap.map(m => m.label)).toEqual(['Next', 'After', 'Later', 'Someday'])
    expect(releases[0]).toEqual(expect.objectContaining({ version: expect.any(String), new: expect.any(Array), improved: expect.any(Array), fixed: expect.any(Array) }))
  })

  it('shows a beta section in the release notes (#458)', () => {
    const { beta } = call('GET', '/release-notes').body
    expect(beta).toEqual(expect.objectContaining({ new: expect.any(Array), improved: expect.any(Array), fixed: expect.any(Array) }))
    expect(beta.new.length + beta.improved.length + beta.fixed.length).toBeGreaterThan(0)
  })
})

describe('a new account (#397)', () => {
  it('starts with only Abbey Road saved, no tags and no streaming service', () => {
    backend.startNew()
    const startup = call('GET', '/startup').body
    expect(startup.library.albums).toEqual([])
    expect(startup.saved_albums.map(a => [a.name, a.starter])).toEqual([['Abbey Road', true]])
    expect(startup.collections).toEqual([])
    expect(startup.folders).toEqual([])
    expect(startup.services).toEqual([])
    expect(call('GET', '/auth/spotify-status').body).toEqual({ has_credentials: false, client_id: null })
    const home = call('GET', '/home').body
    expect(home.recently_played).toEqual([])
  })

  it('moves saved albums with a Spotify link into the library once Spotify is connected', () => {
    backend.startNew()
    const base = { artists: [{ id: 'mb:a', name: 'A' }] }
    call('POST', '/library/albums', { album: { ...base, service_id: 'mb:1', name: 'One' }, spotify_id: '4sb0eMpDn3upAFfyi4q2rw' })
    call('POST', '/library/albums', { album: { ...base, service_id: 'mb:2', name: 'Two' } })
    expect(call('POST', '/library/albums/to-spotify', {}).status).toBe(409)
    call('POST', '/auth/spotify-token', { client_id: 'x', access_token: 'a', refresh_token: 'r', expires_in: 3600 })
    const body = call('POST', '/library/albums/to-spotify', {}).body
    // The starter album stays in Bummer, left out of the count.
    expect(body).toMatchObject({ kept: 1, next: null })
    expect(body.added.map(m => [m.key, m.album.service_id])).toEqual([['mb:1', '4sb0eMpDn3upAFfyi4q2rw']])
    const startup = call('GET', '/startup').body
    expect(startup.saved_albums.map(a => a.name)).toEqual(['Two', 'Abbey Road'])
    expect(startup.library.albums.map(a => a.service_id)).toEqual(['4sb0eMpDn3upAFfyi4q2rw'])
  })

  it('says which services are connected on startup', () => {
    expect(call('GET', '/startup').body.services).toEqual(['spotify'])
  })
})

describe('onboarding (#239)', () => {
  const ID = '0123456789abcdef0123456789abcdef'

  it('can restart onboarding: no stored credentials until the wizard connects again', () => {
    backend.startOnboarding()
    expect(call('GET', '/auth/spotify-status').body).toEqual({ has_credentials: false, client_id: null })
    call('POST', '/auth/spotify-token', { client_id: ID, access_token: 'a', refresh_token: 'r', expires_in: 3600 })
    expect(call('GET', '/auth/spotify-status').body).toEqual({ has_credentials: true, client_id: ID })
  })

  it('checks a Client ID, with prefixes that show the error states', () => {
    expect(call('POST', '/onboarding/check-client-id', { client_id: ID, redirect_uri: 'x' }).body).toEqual({ status: 'ok' })
    expect(call('POST', '/onboarding/check-client-id', { client_id: '0000' + ID.slice(4) }).body).toEqual({ status: 'invalid_client' })
    expect(call('POST', '/onboarding/check-client-id', { client_id: 'ffff' + ID.slice(4) }).body).toEqual({ status: 'redirect_mismatch' })
    expect(call('POST', '/onboarding/check-client-id', { client_id: 'nope' }).status).toBe(422)
  })

  it('shows the wrong-account test result for a Client ID starting eeee', () => {
    call('POST', '/auth/spotify-token', { client_id: 'eeee' + ID.slice(4), access_token: 'a', refresh_token: 'r', expires_in: 3600 })
    expect(call('GET', '/onboarding/test-connection').body).toEqual({ ok: false, code: 'account_not_allowed' })
  })

  it('passes the connection test with the seeded library size', () => {
    const res = call('GET', '/onboarding/test-connection').body
    expect(res.ok).toBe(true)
    expect(res.display_name).toBe('Demo Listener')
    expect(res.saved_albums).toBe(backend.state.albums.length)
  })

  it('saves, returns and clears wizard progress', () => {
    expect(call('GET', '/onboarding/progress').body).toEqual({ step: null, client_id: null, updated_at: null })
    call('PUT', '/onboarding/progress', { step: 'redirect', client_id: null })
    expect(call('GET', '/onboarding/progress').body).toEqual({ step: 'redirect', client_id: null, updated_at: new Date(NOW).toISOString() })
    call('DELETE', '/onboarding/progress')
    expect(call('GET', '/onboarding/progress').body.step).toBeNull()
  })
})

describe('rotation (#312)', () => {
  it('seeds some albums with each level', () => {
    const all = call('GET', '/metadata/all').body
    const levels = Object.values(all).map(m => m.rotation)
    for (const l of ['core', 'high', 'low', 'situational']) expect(levels).toContain(l)
  })

  it('sets and clears an album rotation, and keeps it across reloads', () => {
    const id = call('GET', '/library/albums').body.albums.at(-1).service_id
    expect(call('PUT', `/metadata/${id}/rotation`, { rotation: 'low' }).body).toMatchObject({ service_id: id, rotation: 'low' })
    backend = createDemoBackend({ storage, now: () => clock })
    expect(call('GET', '/metadata/all').body[id].rotation).toBe('low')
    expect(call('DELETE', `/metadata/${id}/rotation`).body).toMatchObject({ service_id: id, rotation: null })
    expect(call('GET', '/metadata/all').body[id]?.rotation ?? null).toBe(null)
  })

  it('rejects an unknown level', () => {
    expect(call('PUT', '/metadata/x/rotation', { rotation: 'heavy' }).status).toBe(422)
  })
})

describe('More on Spotify (#397)', () => {
  it('searches the fake Spotify catalogue for albums and artists, including ones outside the library', () => {
    const albums = call('GET', '/library/spotify-search?q=trio&type=album').body.albums
    const artists = call('GET', '/library/spotify-search?q=trio&type=artist').body.artists
    expect(artists.map(a => a.name)).toContain('Trio Garance')
    expect(albums.length).toBeGreaterThan(0)
    expect(albums.length).toBeLessThanOrEqual(10)
    const library = new Set(call('GET', '/library/albums').body.albums.map(a => a.service_id))
    expect(albums.some(a => !library.has(a.service_id))).toBe(true)
    expect(call('GET', '/library/spotify-search?q=trio&type=label').status).toBe(422)
  })

  it('saves a catalogue album to the library, and its tracks load', () => {
    const [album] = call('GET', '/library/spotify-search?q=trio garance&type=album').body.albums
    expect(call('GET', `/library/albums/${album.service_id}/tracks`).body.tracks.length).toBeGreaterThan(0)
    const res = call('POST', `/library/spotify-albums/${album.service_id}`)
    expect(res.body.source).toBe('spotify')
    expect(call('GET', '/library/albums').body.albums[0].service_id).toBe(album.service_id)
  })
})
