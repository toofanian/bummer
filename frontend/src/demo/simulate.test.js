import { describe, it, expect, vi } from 'vitest'
import { SIMULATIONS, resolveSimulation, simulatedFailure } from './simulate'
import { createDemoFetch } from './install'
import { createDemoBackend } from './backend'

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

describe('resolveSimulation', () => {
  it('is off by default', () => {
    expect(resolveSimulation({ search: '', storage: memoryStorage() })).toBe('none')
  })

  it('takes ?simulate= and remembers it for the tab', () => {
    const storage = memoryStorage()
    expect(resolveSimulation({ search: '?simulate=spotify_down', storage })).toBe('spotify_down')
    expect(resolveSimulation({ search: '', storage })).toBe('spotify_down')
    expect(resolveSimulation({ search: '?simulate=none', storage })).toBe('none')
    expect(resolveSimulation({ search: '', storage })).toBe('none')
  })

  it('ignores unknown modes', () => {
    expect(resolveSimulation({ search: '?simulate=nope', storage: memoryStorage() })).toBe('none')
  })

  it('lists every mode with a label', () => {
    expect(SIMULATIONS.map(s => s.id)).toEqual(
      ['none', 'spotify_down', 'rate_limited', 'server_error', 'saves_fail', 'offline', 'slow'],
    )
    SIMULATIONS.forEach(s => expect(s.label).toMatch(/\S/))
  })
})

describe('simulatedFailure', () => {
  it('none and slow never fail', () => {
    expect(simulatedFailure('none', 'POST', '/library/sync')).toBeNull()
    expect(simulatedFailure('slow', 'GET', '/collections')).toBeNull()
  })

  it('spotify_down fails only Spotify-backed calls, with the backend code', () => {
    expect(simulatedFailure('spotify_down', 'POST', '/library/sync')).toEqual({ status: 502, body: expect.objectContaining({ code: 'spotify_unavailable' }) })
    expect(simulatedFailure('spotify_down', 'GET', '/playback/state').status).toBe(502)
    expect(simulatedFailure('spotify_down', 'GET', '/library/albums/x/tracks').status).toBe(502)
    expect(simulatedFailure('spotify_down', 'GET', '/library/albums')).toBeNull()
    expect(simulatedFailure('spotify_down', 'GET', '/collections')).toBeNull()
  })

  it('rate_limited answers 503 with a retry_after', () => {
    expect(simulatedFailure('rate_limited', 'PUT', '/playback/play')).toEqual({
      status: 503, body: expect.objectContaining({ code: 'spotify_rate_limited', retry_after: 60 }),
    })
  })

  it('server_error fails everything', () => {
    expect(simulatedFailure('server_error', 'GET', '/collections').status).toBe(500)
    expect(simulatedFailure('server_error', 'GET', '/home').body.code).toBe('server_error')
  })

  it('saves_fail fails writes but not reads, sync or playback', () => {
    expect(simulatedFailure('saves_fail', 'POST', '/collections').status).toBe(500)
    expect(simulatedFailure('saves_fail', 'PUT', '/collections/c1/albums/reorder').status).toBe(500)
    expect(simulatedFailure('saves_fail', 'GET', '/collections')).toBeNull()
    expect(simulatedFailure('saves_fail', 'POST', '/library/sync')).toBeNull()
    expect(simulatedFailure('saves_fail', 'POST', '/library/sync-complete')).toBeNull()
    expect(simulatedFailure('saves_fail', 'PUT', '/playback/pause')).toBeNull()
  })

  it('offline is a network failure', () => {
    expect(simulatedFailure('offline', 'GET', '/collections')).toBe('network')
  })
})

describe('createDemoFetch with a simulation', () => {
  const backend = createDemoBackend({ storage: memoryStorage() })

  it('answers the simulated failure instead of the fake backend', async () => {
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0, simulate: () => 'spotify_down' })
    const res = await f('/api/playback/state')
    expect(res.status).toBe(502)
    expect((await res.json()).code).toBe('spotify_unavailable')
    expect((await f('/api/library/albums')).status).toBe(200)
  })

  it('rejects like a dead network when offline', async () => {
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0, simulate: () => 'offline' })
    await expect(f('/api/collections')).rejects.toBeInstanceOf(TypeError)
  })

  it('slows every call down in slow mode', async () => {
    vi.useFakeTimers()
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0, simulate: () => 'slow' })
    let done = false
    f('/api/health').then(() => { done = true })
    await vi.advanceTimersByTimeAsync(1000)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(4000)
    expect(done).toBe(true)
    vi.useRealTimers()
  })
})
