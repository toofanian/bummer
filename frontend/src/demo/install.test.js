import { describe, it, expect, vi } from 'vitest'
import { createDemoFetch, createDemoSupabase, DEMO_SESSION } from './install'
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

  it('reads collection_tags from the fake backend', async () => {
    const backend = createDemoBackend({ storage: memoryStorage() })
    const sb = createDemoSupabase({ backend })
    const { data, error } = await sb.from('collection_tags').select('collection_id, tag_id')
    expect(error).toBeNull()
    expect(data).toEqual(backend.collectionTags())
    expect(data.length).toBeGreaterThan(10)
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
