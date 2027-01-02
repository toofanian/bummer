import { describe, it, expect, beforeEach, vi } from 'vitest'
import { syncLibrary, fetchLibrary, SYNC_FINGERPRINT_KEY, FULL_SYNC_MAX_AGE_MS, SYNC_CHUNK_ALBUMS, LIBRARY_PAGE_ALBUMS } from './librarySync'

const NOW = Date.parse('2026-12-14T12:00:00Z')

function album(id) { return { service_id: id, name: id, artists: ['A'] } }

// Fake backend: Spotify library of `ids`, paged 50 at a time.
function makeApi(ids) {
  const calls = []
  const api = vi.fn(async (path, options = {}) => {
    calls.push([options.method ?? 'GET', path, options.body ? JSON.parse(options.body) : undefined])
    if (path === '/library/sync') {
      const { offset } = JSON.parse(options.body)
      const page = ids.slice(offset, offset + 50)
      return { ok: true, json: async () => ({
        albums: page.map(album), spotify_total: ids.length,
        next_offset: offset + page.length, done: offset + 50 >= ids.length,
      }) }
    }
    if (path === '/library/sync-chunk') return { ok: true, json: async () => ({ ok: true }) }
    if (path === '/library/sync-complete') return { ok: true, json: async () => ({ total: ids.length }) }
    if (path.startsWith('/library/albums')) {
      const q = new URLSearchParams(path.split('?')[1] ?? '')
      const offset = Number(q.get('offset') ?? 0)
      const limit = q.has('limit') ? Number(q.get('limit')) : ids.length
      return { ok: true, json: async () => ({
        albums: ids.slice(offset, offset + limit).map(album), total: ids.length, last_synced: 's1',
      }) }
    }
    throw new Error(`unexpected ${path}`)
  })
  return { api, calls }
}

const ids = n => Array.from({ length: n }, (_, i) => `id${i}`)

beforeEach(() => localStorage.clear())

describe('syncLibrary', () => {
  it('passes on which saved albums the server joined to their synced copy (#397)', async () => {
    const { api } = makeApi(ids(3))
    const base = api.getMockImplementation()
    api.mockImplementation(async (path, options) => (path === '/library/sync-complete'
      ? { ok: true, json: async () => ({ total: 3, joined: [{ key: 'mb:1', album_id: 'id0' }] }) }
      : base(path, options)))
    const result = await syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })
    expect(result.joined).toEqual([{ key: 'mb:1', album_id: 'id0' }])
  })

  it('pages through the whole library, commits it and returns the fresh list', async () => {
    const { api, calls } = makeApi(ids(120))
    const result = await syncLibrary(api, { userId: 'u1', hasServerCache: true, now: NOW })
    expect(calls.filter(c => c[1] === '/library/sync').map(c => c[2].offset)).toEqual([0, 50, 100])
    expect(calls.find(c => c[1] === '/library/sync-complete')[2].albums).toHaveLength(120)
    // The server keeps albums a short sync didn't see instead of removing them.
    expect(calls.find(c => c[1] === '/library/sync-complete')[2].expected_total).toBe(120)
    expect(result.skipped).toBe(false)
    expect(result.albums).toHaveLength(120)
  })

  it('skips the rest of the sync when the first page and total match the last full sync', async () => {
    const first = makeApi(ids(120))
    await syncLibrary(first.api, { userId: 'u1', hasServerCache: true, now: NOW })

    const second = makeApi(ids(120))
    const result = await syncLibrary(second.api, { userId: 'u1', hasServerCache: true, now: NOW + 60_000 })
    expect(second.calls).toHaveLength(1)
    expect(second.calls[0][2]).toEqual({ offset: 0 })
    expect(result).toEqual({ skipped: true, albums: null })
  })

  it('does a full sync when an album was added (first page changes)', async () => {
    await syncLibrary(makeApi(ids(120)).api, { userId: 'u1', hasServerCache: true, now: NOW })
    const next = makeApi(['new', ...ids(120)])
    const result = await syncLibrary(next.api, { userId: 'u1', hasServerCache: true, now: NOW + 1000 })
    expect(result.skipped).toBe(false)
    expect(next.calls.some(c => c[1] === '/library/sync-complete')).toBe(true)
  })

  it('does a full sync when an album was removed (total changes)', async () => {
    await syncLibrary(makeApi(ids(120)).api, { userId: 'u1', hasServerCache: true, now: NOW })
    const fewer = ids(120).filter(id => id !== 'id99')
    const next = makeApi(fewer)
    const result = await syncLibrary(next.api, { userId: 'u1', hasServerCache: true, now: NOW + 1000 })
    expect(result.skipped).toBe(false)
  })

  it('does a full sync once the last one is over a day old', async () => {
    await syncLibrary(makeApi(ids(60)).api, { userId: 'u1', hasServerCache: true, now: NOW })
    const next = makeApi(ids(60))
    const result = await syncLibrary(next.api, { userId: 'u1', hasServerCache: true, now: NOW + FULL_SYNC_MAX_AGE_MS + 1 })
    expect(result.skipped).toBe(false)
  })

  it('does a full sync when the server has no cached library', async () => {
    await syncLibrary(makeApi(ids(60)).api, { userId: 'u1', hasServerCache: true, now: NOW })
    const next = makeApi(ids(60))
    const result = await syncLibrary(next.api, { userId: 'u1', hasServerCache: false, now: NOW + 1000 })
    expect(result.skipped).toBe(false)
  })

  it('keeps fingerprints per user', async () => {
    await syncLibrary(makeApi(ids(60)).api, { userId: 'u1', hasServerCache: true, now: NOW })
    const other = makeApi(ids(60))
    const result = await syncLibrary(other.api, { userId: 'u2', hasServerCache: true, now: NOW + 1000 })
    expect(result.skipped).toBe(false)
  })

  it('does not record a fingerprint when the commit fails', async () => {
    const { api } = makeApi(ids(60))
    const failing = vi.fn(async (path, options) => {
      if (path === '/library/sync-complete') return { ok: false, status: 500, json: async () => ({}) }
      return api(path, options)
    })
    const result = await syncLibrary(failing, { userId: 'u1', hasServerCache: true, now: NOW })
    expect(result.albums).toHaveLength(60)
    expect(localStorage.getItem(SYNC_FINGERPRINT_KEY)).toBeNull()
  })

  it('throws on a failed page instead of looping forever', async () => {
    const api = vi.fn(async () => ({ ok: false, status: 502, json: async () => ({ detail: 'x' }) }))
    await expect(syncLibrary(api, { userId: 'u1', hasServerCache: true, now: NOW })).rejects.toThrow(/502/)
  })

  describe('big libraries (#544)', () => {
    it('sends a big library in chunks, then commits them by sync id', async () => {
      const n = SYNC_CHUNK_ALBUMS * 2 + 10
      const { api, calls } = makeApi(ids(n))
      await syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })
      const chunks = calls.filter(c => c[1] === '/library/sync-chunk').map(c => c[2])
      expect(chunks.map(c => c.index)).toEqual([0, 1, 2])
      expect(chunks.map(c => c.albums.length)).toEqual([SYNC_CHUNK_ALBUMS, SYNC_CHUNK_ALBUMS, 10])
      expect(new Set(chunks.map(c => c.sync_id)).size).toBe(1)
      const commit = calls.find(c => c[1] === '/library/sync-complete')[2]
      expect(commit).toEqual({ sync_id: chunks[0].sync_id, chunks: 3, expected_total: n })
      // The commit comes after every chunk.
      const order = calls.map(c => c[1]).filter(p => p.startsWith('/library/sync-'))
      expect(order.at(-1)).toBe('/library/sync-complete')
    })

    it('keeps sending a small library in one commit', async () => {
      const { api, calls } = makeApi(ids(120))
      await syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })
      expect(calls.some(c => c[1] === '/library/sync-chunk')).toBe(false)
    })

    it('commits nothing when a chunk fails, and says so', async () => {
      const { api, calls } = makeApi(ids(SYNC_CHUNK_ALBUMS + 1))
      const base = api.getMockImplementation()
      api.mockImplementation(async (path, options) => (path === '/library/sync-chunk' && JSON.parse(options.body).index === 1
        ? { ok: false, status: 500, json: async () => ({ detail: 'boom' }) }
        : base(path, options)))
      await expect(syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })).rejects.toBeTruthy()
      expect(calls.some(c => c[1] === '/library/sync-complete')).toBe(false)
      // No fingerprint: the next open syncs again.
      expect(localStorage.getItem(SYNC_FINGERPRINT_KEY)).toBeNull()
    })

    it('does not save the fingerprint when the commit fails', async () => {
      const { api } = makeApi(ids(SYNC_CHUNK_ALBUMS + 1))
      const base = api.getMockImplementation()
      api.mockImplementation(async (path, options) => (path === '/library/sync-complete'
        ? { ok: false, status: 409, json: async () => ({ detail: { code: 'sync_incomplete' } }) }
        : base(path, options)))
      await expect(syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })).rejects.toBeTruthy()
      expect(localStorage.getItem(SYNC_FINGERPRINT_KEY)).toBeNull()
    })

    it('reads a big library back in pages after the commit', async () => {
      const n = LIBRARY_PAGE_ALBUMS + 7
      const { api, calls } = makeApi(ids(n))
      const result = await syncLibrary(api, { userId: 'u1', hasServerCache: false, now: NOW })
      const reads = calls.filter(c => c[1].startsWith('/library/albums')).map(c => c[1])
      expect(reads).toEqual([
        `/library/albums?offset=0&limit=${LIBRARY_PAGE_ALBUMS}`,
        `/library/albums?offset=${LIBRARY_PAGE_ALBUMS}&limit=${LIBRARY_PAGE_ALBUMS}`,
      ])
      expect(result.albums).toHaveLength(n)
    })
  })
})

describe('fetchLibrary (#544)', () => {
  it('reads every page and returns the whole library', async () => {
    const { api } = makeApi(ids(LIBRARY_PAGE_ALBUMS * 2 + 3))
    const lib = await fetchLibrary(api)
    expect(lib.albums).toHaveLength(LIBRARY_PAGE_ALBUMS * 2 + 3)
    expect(lib.albums[LIBRARY_PAGE_ALBUMS].service_id).toBe(`id${LIBRARY_PAGE_ALBUMS}`)
    expect(lib.lastSynced).toBe('s1')
  })

  it('starts over when the library changes between pages', async () => {
    let version = 0
    const all = ids(LIBRARY_PAGE_ALBUMS + 1)
    const api = vi.fn(async path => {
      const q = new URLSearchParams(path.split('?')[1])
      const offset = Number(q.get('offset'))
      // A sync from another device lands after the first page.
      if (offset > 0 && version === 0) version = 1
      return { ok: true, json: async () => ({
        albums: all.slice(offset, offset + LIBRARY_PAGE_ALBUMS).map(album),
        total: all.length, last_synced: `v${version}`,
      }) }
    })
    const lib = await fetchLibrary(api)
    expect(lib.lastSynced).toBe('v1')
    expect(lib.albums).toHaveLength(all.length)
    expect(api.mock.calls.length).toBe(4)
  })

  it('throws when a page fails', async () => {
    const api = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    await expect(fetchLibrary(api)).rejects.toBeTruthy()
  })
})
