import { describe, it, expect, beforeEach, vi } from 'vitest'
import { syncLibrary, SYNC_FINGERPRINT_KEY, FULL_SYNC_MAX_AGE_MS } from './librarySync'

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
    if (path === '/library/sync-complete') return { ok: true, json: async () => ({ total: ids.length }) }
    if (path === '/library/albums') return { ok: true, json: async () => ({ albums: ids.map(album) }) }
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
})
