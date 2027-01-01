import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('apiFetch', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  })

  it('includes Authorization header when session provided', async () => {
    const { apiFetch } = await import('./api')
    const session = { access_token: 'my-jwt' }
    await apiFetch('/library/albums', {}, session)
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/library/albums'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer my-jwt' }),
      })
    )
  })

  it('omits Authorization header when no session', async () => {
    const { apiFetch } = await import('./api')
    await apiFetch('/library/albums', {}, null)
    const call = fetch.mock.calls[0]
    expect(call[1].headers).not.toHaveProperty('Authorization')
  })

  it('merges custom headers with defaults', async () => {
    const { apiFetch } = await import('./api')
    const session = { access_token: 'tok' }
    await apiFetch('/test', { headers: { 'X-Custom': 'val' } }, session)
    const call = fetch.mock.calls[0]
    expect(call[1].headers).toHaveProperty('Authorization', 'Bearer tok')
    expect(call[1].headers).toHaveProperty('X-Custom', 'val')
    expect(call[1].headers).toHaveProperty('Content-Type', 'application/json')
  })

  it('passes through other options like method and body', async () => {
    const { apiFetch } = await import('./api')
    await apiFetch('/test', { method: 'POST', body: '{}' })
    const call = fetch.mock.calls[0]
    expect(call[1].method).toBe('POST')
    expect(call[1].body).toBe('{}')
  })

  it('prepends API base URL to path', async () => {
    const { apiFetch } = await import('./api')
    await apiFetch('/some/path')
    const call = fetch.mock.calls[0]
    expect(call[0]).toBe('http://127.0.0.1:8000/some/path')
  })
})

describe('apiFetch spotify re-auth signal', () => {
  function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  async function callWith(response) {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    const { apiFetch, SPOTIFY_REAUTH_EVENT } = await import('./api')
    const listener = vi.fn()
    window.addEventListener(SPOTIFY_REAUTH_EVENT, listener)
    const res = await apiFetch('/playback/state')
    await new Promise(resolve => setTimeout(resolve, 0))
    window.removeEventListener(SPOTIFY_REAUTH_EVENT, listener)
    return { res, listener }
  }

  it('dispatches the re-auth event on 401 spotify_reauth_required', async () => {
    const { listener } = await callWith(
      jsonResponse(401, { detail: 'expired', code: 'spotify_reauth_required' })
    )
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('leaves the response body readable for the caller', async () => {
    const { res } = await callWith(
      jsonResponse(401, { detail: 'expired', code: 'spotify_reauth_required' })
    )
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ detail: 'expired', code: 'spotify_reauth_required' })
  })

  it('dispatches the no-service event, not re-auth, on 409 no_service (#397)', async () => {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(409, { detail: 'none', code: 'no_service' })))
    const { apiFetch, SPOTIFY_REAUTH_EVENT, NO_SERVICE_EVENT } = await import('./api')
    const reauth = vi.fn()
    const none = vi.fn()
    window.addEventListener(SPOTIFY_REAUTH_EVENT, reauth)
    window.addEventListener(NO_SERVICE_EVENT, none)
    const res = await apiFetch('/playback/state')
    await new Promise(resolve => setTimeout(resolve, 0))
    window.removeEventListener(SPOTIFY_REAUTH_EVENT, reauth)
    window.removeEventListener(NO_SERVICE_EVENT, none)
    expect(none).toHaveBeenCalledTimes(1)
    expect(reauth).not.toHaveBeenCalled()
    expect(res.status).toBe(409)
  })

  it('ignores a 401 without the re-auth code', async () => {
    const { listener } = await callWith(jsonResponse(401, { detail: 'Invalid token' }))
    expect(listener).not.toHaveBeenCalled()
  })

  it('ignores the code on a non-401 status', async () => {
    const { listener } = await callWith(
      jsonResponse(500, { code: 'spotify_reauth_required' })
    )
    expect(listener).not.toHaveBeenCalled()
  })

  it('ignores a 401 with a non-JSON body', async () => {
    const { listener } = await callWith(new Response('nope', { status: 401 }))
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('apiFetch spotify rate-limit signal', () => {
  function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  async function callWith(response) {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    const mod = await import('./api')
    const listener = vi.fn()
    window.addEventListener(mod.SPOTIFY_RATE_LIMITED_EVENT, listener)
    await mod.apiFetch('/playback/state')
    await new Promise(resolve => setTimeout(resolve, 0))
    window.removeEventListener(mod.SPOTIFY_RATE_LIMITED_EVENT, listener)
    return { mod, listener }
  }

  it('dispatches the rate-limit event and backs off on 503 spotify_quota_exceeded', async () => {
    const before = Date.now()
    const { mod, listener } = await callWith(
      jsonResponse(503, { code: 'spotify_quota_exceeded', retry_after: 120 })
    )
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mod.isSpotifyRateLimited()).toBe(true)
    const until = mod.spotifyRateLimitedUntil()
    expect(until).toBeGreaterThanOrEqual(before + 120_000)
    expect(listener.mock.calls[0][0].detail.until).toBe(until)
  })

  it('treats spotify_rate_limited the same way', async () => {
    const { mod, listener } = await callWith(
      jsonResponse(503, { code: 'spotify_rate_limited', retry_after: 5 })
    )
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mod.isSpotifyRateLimited()).toBe(true)
  })

  it('backs off for a default minute when Spotify gives no Retry-After', async () => {
    const before = Date.now()
    const { mod } = await callWith(
      jsonResponse(503, { code: 'spotify_quota_exceeded', retry_after: null })
    )
    expect(mod.spotifyRateLimitedUntil()).toBeGreaterThanOrEqual(before + 60_000)
  })

  it('caps a very long Retry-After at ten minutes', async () => {
    const before = Date.now()
    const { mod } = await callWith(
      jsonResponse(503, { code: 'spotify_quota_exceeded', retry_after: 86400 })
    )
    expect(mod.spotifyRateLimitedUntil()).toBeLessThanOrEqual(Date.now() + 600_000)
    expect(mod.spotifyRateLimitedUntil()).toBeGreaterThanOrEqual(before + 600_000)
  })

  it('ignores a 503 without a rate-limit code', async () => {
    const { mod, listener } = await callWith(jsonResponse(503, { detail: 'down' }))
    expect(listener).not.toHaveBeenCalled()
    expect(mod.isSpotifyRateLimited()).toBe(false)
  })
})

describe('apiFetch timeout', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  function hangingFetch() {
    return vi.fn((_url, opts) => new Promise((_resolve, reject) => {
      opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
  }

  it('rejects with a TimeoutError when the server never answers', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const { apiFetch } = await import('./api')
    const p = apiFetch('/slow', { timeoutMs: 1000 })
    const assertion = expect(p).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(1001)
    await assertion
  })

  it('has a default timeout', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const { apiFetch } = await import('./api')
    const p = apiFetch('/slow')
    const assertion = expect(p).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(60_000)
    await assertion
  })

  it('does not send timeoutMs to fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const { apiFetch } = await import('./api')
    await apiFetch('/x', { timeoutMs: 5 })
    expect(fetch.mock.calls[0][1]).not.toHaveProperty('timeoutMs')
  })

  it('still honours a caller abort signal', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const { apiFetch } = await import('./api')
    const ctrl = new AbortController()
    const p = apiFetch('/x', { signal: ctrl.signal })
    const assertion = expect(p).rejects.toMatchObject({ name: 'AbortError' })
    ctrl.abort()
    await assertion
  })
})

describe('apiFetch spotify-unavailable signal', () => {
  beforeEach(() => vi.resetModules())

  it('fires an event when the backend says Spotify is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ code: 'spotify_unavailable' }), { status: 502 })))
    const { apiFetch, SPOTIFY_UNAVAILABLE_EVENT } = await import('./api')
    const handler = vi.fn()
    window.addEventListener(SPOTIFY_UNAVAILABLE_EVENT, handler)
    await apiFetch('/playback/state')
    await new Promise(r => setTimeout(r, 0))
    window.removeEventListener(SPOTIFY_UNAVAILABLE_EVENT, handler)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('does not fire for other 502s', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad gateway', { status: 502 })))
    const { apiFetch, SPOTIFY_UNAVAILABLE_EVENT } = await import('./api')
    const handler = vi.fn()
    window.addEventListener(SPOTIFY_UNAVAILABLE_EVENT, handler)
    await apiFetch('/x')
    await new Promise(r => setTimeout(r, 0))
    window.removeEventListener(SPOTIFY_UNAVAILABLE_EVENT, handler)
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('apiFetch keeps the sign-in token fresh (#327)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  })

  const nowS = () => Math.floor(Date.now() / 1000)
  const authOf = call => call[1].headers.Authorization

  it('gets a fresh session before sending an expired token', async () => {
    const { apiFetch, setSessionRefresher } = await import('./api')
    const refresher = vi.fn().mockResolvedValue({ access_token: 'fresh', expires_at: nowS() + 3600 })
    setSessionRefresher(refresher)
    await apiFetch('/library/sync', {}, { access_token: 'stale', expires_at: nowS() - 60 })
    expect(refresher).toHaveBeenCalledTimes(1)
    expect(authOf(fetch.mock.calls[0])).toBe('Bearer fresh')
  })

  it('also refreshes a token about to expire', async () => {
    const { apiFetch, setSessionRefresher } = await import('./api')
    const refresher = vi.fn().mockResolvedValue({ access_token: 'fresh', expires_at: nowS() + 3600 })
    setSessionRefresher(refresher)
    await apiFetch('/x', {}, { access_token: 'stale', expires_at: nowS() + 10 })
    expect(authOf(fetch.mock.calls[0])).toBe('Bearer fresh')
  })

  it('sends a token that is still good without asking', async () => {
    const { apiFetch, setSessionRefresher } = await import('./api')
    const refresher = vi.fn()
    setSessionRefresher(refresher)
    await apiFetch('/x', {}, { access_token: 'good', expires_at: nowS() + 3600 })
    expect(refresher).not.toHaveBeenCalled()
    expect(authOf(fetch.mock.calls[0])).toBe('Bearer good')
  })

  it('keeps the old token if the refresh fails', async () => {
    const { apiFetch, setSessionRefresher } = await import('./api')
    setSessionRefresher(vi.fn().mockRejectedValue(new Error('offline')))
    await apiFetch('/x', {}, { access_token: 'stale', expires_at: nowS() - 60 })
    expect(authOf(fetch.mock.calls[0])).toBe('Bearer stale')
  })
})

describe('apiFetch background requests (#327)', () => {
  beforeEach(() => vi.resetModules())

  async function eventDetail(eventName, response, options) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    const mod = await import('./api')
    const handler = vi.fn()
    window.addEventListener(mod[eventName], handler)
    await mod.apiFetch('/playback/state', options)
    await new Promise(r => setTimeout(r, 0))
    window.removeEventListener(mod[eventName], handler)
    return handler.mock.calls[0]?.[0]?.detail
  }

  const res = (status, body) => new Response(JSON.stringify(body), { status })

  it('marks a Spotify-down signal from a background request', async () => {
    expect(await eventDetail('SPOTIFY_UNAVAILABLE_EVENT', res(502, { code: 'spotify_unavailable' }), { background: true }))
      .toMatchObject({ background: true })
    expect(await eventDetail('SPOTIFY_UNAVAILABLE_EVENT', res(502, { code: 'spotify_unavailable' }), {}))
      .toMatchObject({ background: false })
  })

  it('marks a rate-limit signal from a background request', async () => {
    expect(await eventDetail('SPOTIFY_RATE_LIMITED_EVENT', res(503, { code: 'spotify_rate_limited' }), { background: true }))
      .toMatchObject({ background: true })
  })

  it('does not send the background flag to fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const { apiFetch } = await import('./api')
    await apiFetch('/x', { background: true })
    expect(fetch.mock.calls[0][1]).not.toHaveProperty('background')
  })
})

// App health stats (#508): every request's route, status and time.
describe('apiFetch usage stats', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('reports each answered request', async () => {
    const res = { ok: false, status: 502, clone: () => ({ json: () => Promise.resolve({}) }) }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res))
    const usage = await import('./lib/usage')
    const spy = vi.spyOn(usage, 'recordResponse')
    const { apiFetch } = await import('./api')
    await apiFetch('/library/albums/abc/tracks', { method: 'GET' }, { access_token: 't' })
    expect(spy).toHaveBeenCalledWith('GET', '/library/albums/abc/tracks', res, expect.any(Number))
  })

  it('reports a timeout or a dropped connection as status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const usage = await import('./lib/usage')
    const spy = vi.spyOn(usage, 'recordCall')
    const { apiFetch } = await import('./api')
    await expect(apiFetch('/playback/state', {}, null)).rejects.toThrow()
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/playback/state', status: 0, code: 'network' }))
  })

  it('leaves out requests the caller cancelled', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
    const usage = await import('./lib/usage')
    const spy = vi.spyOn(usage, 'recordCall')
    const { apiFetch } = await import('./api')
    const controller = new AbortController()
    controller.abort()
    await expect(apiFetch('/playback/state', { signal: controller.signal }, null)).rejects.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })
})
