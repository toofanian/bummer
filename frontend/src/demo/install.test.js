import { describe, it, expect, vi } from 'vitest'
import { createDemoFetch, createDemoSupabase, DEMO_SESSION, forgetCachedCovers } from './install'
import { createDemoBackend } from './backend'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

describe('createDemoFetch', () => {
  const backend = createDemoBackend({ storage: memoryStorage() })

  it('answers API calls from the fake backend (relative API base)', async () => {
    const realFetch = vi.fn()
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch, delayMs: 0 })
    const res = await f('/api/library/albums', { headers: { Authorization: 'Bearer demo' } })
    expect(realFetch).not.toHaveBeenCalled()
    expect(res.status).toBe(200)
    expect((await res.json()).albums.length).toBeGreaterThan(100)
  })

  it('answers API calls for an absolute API base and passes JSON bodies through', async () => {
    const f = createDemoFetch({ backend, apiBase: 'http://127.0.0.1:8000', realFetch: vi.fn(), delayMs: 0 })
    const res = await f('http://127.0.0.1:8000/collections', { method: 'POST', body: JSON.stringify({ name: 'From fetch' }) })
    expect(res.status).toBe(201)
    expect((await res.json()).name).toBe('From fetch')
  })

  it('swaps SVG covers for bitmaps when given a rasterizer (#338)', async () => {
    const covers = { process: vi.fn(async body => ({ ...body, swapped: true })) }
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0, covers })
    const res = await f('/api/library/albums')
    expect(covers.process).toHaveBeenCalledTimes(1)
    expect((await res.json()).swapped).toBe(true)
  })

  it('answers the export with the zip file (#442)', async () => {
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0 })
    const res = await f('/api/export')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/zip')
    const bytes = new Uint8Array(await (await res.blob()).arrayBuffer())
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b])
  })

  it('returns an empty body for 204 responses', async () => {
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0 })
    const res = await f('/api/playback/pause', { method: 'PUT' })
    expect(res.status).toBe(204)
    expect(res.ok).toBe(true)
    expect(await res.text()).toBe('')
  })

  it('accepts a Request object', async () => {
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch: vi.fn(), delayMs: 0 })
    const res = await f(new Request('http://localhost/api/health'))
    expect((await res.json()).status).toBe('ok')
  })

  it('passes every other request to the real fetch', async () => {
    const realFetch = vi.fn().mockResolvedValue('real')
    const f = createDemoFetch({ backend, apiBase: '/api', realFetch, delayMs: 0 })
    expect(await f('/assets/logo.svg')).toBe('real')
    expect(await f('https://example.com/api/x')).toBe('real')
    expect(realFetch).toHaveBeenCalledTimes(2)
  })
})

describe('createDemoSupabase', () => {
  it('is always signed in as the demo user', async () => {
    const sb = createDemoSupabase({ backend: createDemoBackend({ storage: memoryStorage() }) })
    const { data } = await sb.auth.getSession()
    expect(data.session).toBe(DEMO_SESSION)
    expect(data.session.access_token).toBeTruthy()
    expect(data.session.user.email).toMatch(/demo/)
    const cb = vi.fn()
    const { data: { subscription } } = sb.auth.onAuthStateChange(cb)
    expect(typeof subscription.unsubscribe).toBe('function')
  })

  it('sign out resets the demo data and reloads', async () => {
    const backend = createDemoBackend({ storage: memoryStorage() })
    const reload = vi.fn()
    const sb = createDemoSupabase({ backend, reload })
    backend.handle('POST', '/collections', { name: 'Temp' })
    await sb.auth.signOut()
    expect(backend.handle('GET', '/collections').body.some(c => c.name === 'Temp')).toBe(false)
    expect(reload).toHaveBeenCalled()
  })
})

describe('createDemoFetch: Spotify token exchange (#239)', () => {
  it('answers the Spotify token endpoint with fake tokens so the wizard can finish', async () => {
    const realFetch = vi.fn()
    const f = createDemoFetch({ backend: createDemoBackend({ storage: memoryStorage() }), apiBase: '/api', realFetch, delayMs: 0 })
    const res = await f('https://accounts.spotify.com/api/token', { method: 'POST', body: 'grant_type=authorization_code' })
    expect(realFetch).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.access_token).toMatch(/^demo-/)
    expect(body.refresh_token).toMatch(/^demo-/)
    expect(body.expires_in).toBe(3600)
  })
})

describe('forgetCachedCovers (#338)', () => {
  it("drops the app's cached library and Home, whose demo cover URLs die with the page", () => {
    const store = new Map([['bsi_albums_cache', '{}'], ['bsi_home_cache', '{}'], ['bsi_sync_fingerprint', '{}'], ['library_view_mode', 'grid']])
    const storage = { removeItem: k => store.delete(k) }
    forgetCachedCovers(storage)
    expect([...store.keys()]).toEqual(['library_view_mode'])
  })
})
