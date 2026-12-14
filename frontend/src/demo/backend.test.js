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
    expect(call('POST', '/library/sync-complete', { albums: all }).body).toEqual({ total })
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
      artists: expect.any(Array),
    })
    expect(call('GET', '/library/albums/nope/tracks').status).toBe(404)
  })

  it('counts listens from play history', () => {
    const counts = call('GET', '/library/listen-counts').body.counts
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBeGreaterThan(40)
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
    const [t1, t2] = call('GET', '/tags').body
    call('PUT', `/collections/${col.id}/tags`, { tag_ids: [t1.id, t2.id] })
    expect(call('GET', `/collections/${col.id}/tags`).body.map(t => t.id).sort()).toEqual([t1.id, t2.id].sort())
    expect(call('GET', `/tags/${t1.id}/collections`).body).toContainEqual({ collection_id: col.id })
    expect(backend.collectionTags().some(r => r.collection_id === col.id && r.tag_id === t2.id)).toBe(true)
  })
})

describe('tags (folders)', () => {
  it('creates nested folders and rejects duplicate names at one level', () => {
    const parent = call('POST', '/tags', { name: 'Top' }).body
    const child = call('POST', '/tags', { name: 'Child', parent_tag_id: parent.id })
    expect(child.status).toBe(201)
    expect(child.body.parent_tag_id).toBe(parent.id)
    expect(child.body.position).toBe(0)
    expect(call('POST', '/tags', { name: 'Child', parent_tag_id: parent.id }).status).toBe(409)
  })

  it('deleting a folder deletes its subfolders and their collection links', () => {
    const parent = call('POST', '/tags', { name: 'Top' }).body
    const child = call('POST', '/tags', { name: 'Child', parent_tag_id: parent.id }).body
    const col = call('GET', '/collections').body[0]
    call('PUT', `/collections/${col.id}/tags`, { tag_ids: [child.id] })
    expect(call('DELETE', `/tags/${parent.id}`).status).toBe(204)
    const ids = call('GET', '/tags').body.map(t => t.id)
    expect(ids).not.toContain(parent.id)
    expect(ids).not.toContain(child.id)
    expect(backend.collectionTags().some(r => r.tag_id === child.id)).toBe(false)
    expect(call('DELETE', `/tags/${parent.id}`).status).toBe(404)
  })

  it('renames, moves and reorders folders', () => {
    const a = call('POST', '/tags', { name: 'A' }).body
    const b = call('POST', '/tags', { name: 'B' }).body
    expect(call('PATCH', `/tags/${a.id}`, { name: 'A2' }).body.name).toBe('A2')
    expect(call('PUT', `/tags/${b.id}/move`, { parent_tag_id: a.id, position: 0 }).body.parent_tag_id).toBe(a.id)
    const c = call('POST', '/tags', { name: 'C', parent_tag_id: a.id }).body
    call('PUT', '/tags/reorder', { parent_tag_id: a.id, tag_ids: [c.id, b.id] })
    const tags = call('GET', '/tags').body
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

describe('artist aliases (#228)', () => {
  it('starts with a seeded alias and supports set and delete', () => {
    const start = call('GET', '/artists/aliases').body.aliases
    expect(start).toEqual({ arbour: 'Celeste Arbour' })
    const key = 'n. kurt'
    expect(call('PUT', `/artists/aliases/${encodeURIComponent(key)}`, { canonical: 'Nadia Kurt' }).body)
      .toEqual({ raw_key: key, canonical: 'Nadia Kurt' })
    expect(call('GET', '/artists/aliases').body.aliases[key]).toBe('Nadia Kurt')
    expect(call('PUT', '/artists/aliases/x', {}).status).toBe(422)
    expect(call('DELETE', `/artists/aliases/${encodeURIComponent(key)}`).body).toEqual({ deleted: true })
    expect(call('DELETE', `/artists/aliases/${encodeURIComponent(key)}`).status).toBe(404)
  })

  it('keeps artist and label aliases apart', () => {
    call('PUT', '/artists/aliases/copperleaf', { canonical: 'X' })
    expect(call('GET', '/labels/aliases').body.aliases.copperleaf).toBeUndefined()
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

  it('returns 30 days of history grouped by day', () => {
    const { days } = call('GET', '/digest/history').body
    expect(days.length).toBeGreaterThan(10)
    expect(days[0].plays[0].album.artists.every(a => typeof a === 'string')).toBe(true)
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

  it('answers unknown routes with 404 and export with a clear message', () => {
    expect(call('GET', '/nope').status).toBe(404)
    const res = call('GET', '/export')
    expect(res.status).toBe(501)
    expect(res.body.detail).toMatch(/demo/i)
  })

  it('reports health', () => {
    expect(call('GET', '/health').body.status).toBe('ok')
  })
})
