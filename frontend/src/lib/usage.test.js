import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  configureUsage, setUsageSession, recordCall, recordResponse, recordView, recordCrash,
  recordSync, recordOpen, flushUsage, resetUsage, FLUSH_MS, SLOW_MS,
} from './usage'
import { routePattern } from './usageRoutes'

const SESSION = { access_token: 'tok' }

function sent(fetchMock) {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith('/usage'))
    .map(([, opts]) => JSON.parse(opts.body))
}

describe('routePattern', () => {
  it('names a path by its route pattern, never its values', () => {
    expect(routePattern('GET', '/library/albums/4aawyAB9vmqN3uQ7FjRGTy/tracks')).toBe('GET /library/albums/{album_id}/tracks')
    expect(routePattern('put', '/labels/aliases/Sub%20Pop')).toBe('PUT /labels/aliases/{raw_key}')
    expect(routePattern('PUT', '/labels/aliases/a/b')).toBe('PUT /labels/aliases/{raw_key}')
    expect(routePattern('GET', '/library/spotify-search?q=beatles&type=album')).toBe('GET /library/spotify-search')
    expect(routePattern('GET', '/collections/album-index')).toBe('GET /collections/album-index')
    expect(routePattern('PUT', '/collections/reorder')).toBe('PUT /collections/reorder')
    expect(routePattern('GET', '/nope')).toBeNull()
  })
})

describe('usage stats', () => {
  let fetchMock
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn(() => Promise.resolve({ ok: true, status: 204 }))
    globalThis.fetch = fetchMock
    resetUsage()
  })
  afterEach(() => {
    resetUsage()
    vi.useRealTimers()
  })

  it('sends nothing until the server says to collect', async () => {
    setUsageSession(SESSION)
    recordView('home')
    await flushUsage()
    expect(sent(fetchMock)).toEqual([])
  })

  it('sends nothing and keeps nothing when collection is off', async () => {
    setUsageSession(SESSION)
    recordOpen()
    recordView('home')
    configureUsage({ collect: false })
    configureUsage({ collect: true })
    await flushUsage()
    expect(sent(fetchMock)).toEqual([])
  })

  it('keeps what happened before the server answered, then sends it in one batch', async () => {
    setUsageSession(SESSION)
    recordOpen()
    recordView('home')
    recordView('home') // same screen again: one view
    recordView('library-albums')
    configureUsage({ collect: true })
    await flushUsage()
    const [batch] = sent(fetchMock)
    expect(batch.events.map(e => [e.kind, e.name])).toEqual([
      ['open', 'app'], ['view', 'home'], ['view', 'library-albums'],
    ])
    expect(batch.device).toMatch(/^(phone|desktop)$/)
    expect(typeof batch.build).toBe('string')
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/usage$/)
    expect(opts.headers.Authorization).toBe('Bearer tok')
  })

  it('rolls calls up per route and sends failed or slow ones on their own', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    recordCall({ method: 'GET', path: '/playback/state', status: 200, ms: 100 })
    recordCall({ method: 'GET', path: '/playback/state', status: 200, ms: 300 })
    recordCall({ method: 'GET', path: '/library/albums/xyz/tracks', status: 502, ms: 50, code: 'spotify_unavailable' })
    recordCall({ method: 'PUT', path: '/playback/play', status: 204, ms: SLOW_MS + 1 })
    recordCall({ method: 'GET', path: '/not/ours', status: 200, ms: 1 })
    await flushUsage()
    const [batch] = sent(fetchMock)
    const calls = batch.events.filter(e => e.kind === 'calls')
    expect(calls).toContainEqual(expect.objectContaining({ name: 'GET /playback/state', count: 2, ms: 400 }))
    const api = batch.events.filter(e => e.kind === 'api')
    expect(api).toEqual([
      expect.objectContaining({ name: 'GET /library/albums/{album_id}/tracks', status: 502, code: 'spotify_unavailable' }),
      expect.objectContaining({ name: 'PUT /playback/play', status: 204, ms: SLOW_MS + 1 }),
    ])
    expect(JSON.stringify(batch)).not.toContain('xyz')
  })

  it('reads the error code from a failed response', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    const res = { status: 401, clone: () => ({ json: () => Promise.resolve({ code: 'spotify_reauth_required' }) }) }
    await recordResponse('GET', '/playback/state', res, 80)
    await flushUsage()
    const [batch] = sent(fetchMock)
    expect(batch.events).toContainEqual(expect.objectContaining({ kind: 'api', status: 401, code: 'spotify_reauth_required' }))
  })

  it('records crashes by error type only, and sends them soon', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    const err = new TypeError("Cannot read properties of undefined (reading 'Abbey Road')")
    recordCrash(err, 'render')
    await vi.advanceTimersByTimeAsync(5000)
    const [batch] = sent(fetchMock)
    expect(batch.events).toEqual([expect.objectContaining({ kind: 'crash', name: 'TypeError', code: 'render' })])
    expect(JSON.stringify(batch)).not.toContain('Abbey')
  })

  it('records a library sync with its time and size', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    recordSync({ ok: false, ms: 4200, count: 1234 })
    await flushUsage()
    expect(sent(fetchMock)[0].events).toEqual([expect.objectContaining({ kind: 'sync', name: 'library', code: 'failed', ms: 4200, count: 1234 })])
  })

  it('sends a batch every minute while there is something to send', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    recordView('home')
    await vi.advanceTimersByTimeAsync(FLUSH_MS)
    expect(sent(fetchMock)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(FLUSH_MS)
    expect(sent(fetchMock)).toHaveLength(1) // nothing new
  })

  it('sends at most 50 events a batch and keeps the rest for the next', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    for (let i = 0; i < 70; i++) recordView(i % 2 ? 'home' : 'library-albums')
    await flushUsage()
    await flushUsage()
    const batches = sent(fetchMock)
    expect(batches[0].events).toHaveLength(50)
    expect(batches[1].events).toHaveLength(20)
  })

  it('never throws and never retries when sending fails', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('offline')))
    recordView('home')
    await expect(flushUsage()).resolves.toBeUndefined()
    await flushUsage()
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    globalThis.fetch = vi.fn(() => { throw new Error('sync throw') })
    recordView('library-albums')
    await expect(flushUsage()).resolves.toBeUndefined()
  })

  it('sends with keepalive when the page is hidden', async () => {
    configureUsage({ collect: true })
    setUsageSession(SESSION)
    recordView('home')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
    expect(fetchMock.mock.calls[0][1].keepalive).toBe(true)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  it('needs a signed-in session to send', async () => {
    configureUsage({ collect: true })
    recordView('home')
    await flushUsage()
    expect(sent(fetchMock)).toEqual([])
    setUsageSession(SESSION)
    await flushUsage()
    expect(sent(fetchMock)).toHaveLength(1)
  })

  it('caps what it holds while waiting', async () => {
    setUsageSession(SESSION)
    for (let i = 0; i < 500; i++) recordView(i % 2 ? 'home' : 'digest')
    configureUsage({ collect: true })
    let total = 0
    for (let i = 0; i < 10; i++) await flushUsage()
    for (const b of sent(fetchMock)) total += b.events.length
    expect(total).toBe(200)
  })
})
