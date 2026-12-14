import { describe, it, expect, afterEach, vi } from 'vitest'
import { ApiError, errorFromResponse, errorKind, describeError, isNetworkError } from './errors'

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('errorFromResponse', () => {
  it('reads the backend code and status', async () => {
    const err = await errorFromResponse(jsonResponse(502, { detail: 'x', code: 'spotify_unavailable' }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(502)
    expect(err.code).toBe('spotify_unavailable')
  })

  it('copes with a non-JSON body', async () => {
    const err = await errorFromResponse(new Response('<html>Bad gateway</html>', { status: 504 }))
    expect(err.status).toBe(504)
    expect(err.code).toBe(null)
  })
})

describe('errorKind', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    [new ApiError({ status: 502, code: 'spotify_unavailable' }), 'spotify_down'],
    [new ApiError({ status: 502, code: 'spotify_error' }), 'spotify_down'],
    [new ApiError({ status: 503, code: 'spotify_rate_limited' }), 'rate_limited'],
    [new ApiError({ status: 503, code: 'spotify_quota_exceeded' }), 'rate_limited'],
    [new ApiError({ status: 401, code: 'spotify_reauth_required' }), 'reauth'],
    [new ApiError({ status: 503, code: 'database_unavailable' }), 'server'],
    [new ApiError({ status: 500, code: 'server_error' }), 'server'],
    [new ApiError({ status: 504, code: null }), 'server'],
    [new ApiError({ status: 404, code: null }), 'unknown'],
    [new TypeError('Failed to fetch'), 'network'],
    [Object.assign(new Error('timed out'), { name: 'TimeoutError' }), 'timeout'],
    [new Error('whatever'), 'unknown'],
  ])('%s -> %s', (err, kind) => {
    expect(errorKind(err)).toBe(kind)
  })

  it('says offline when the browser is offline, whatever the error', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(errorKind(new TypeError('Failed to fetch'))).toBe('offline')
  })
})

describe('isNetworkError', () => {
  it('is true for fetch TypeErrors and timeouts only', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkError(Object.assign(new Error('t'), { name: 'TimeoutError' }))).toBe(true)
    expect(isNetworkError(new ApiError({ status: 500 }))).toBe(false)
  })
})

describe('describeError', () => {
  it('gives a short title and a plain message for every kind', () => {
    for (const kind of ['offline', 'network', 'timeout', 'spotify_down', 'rate_limited', 'reauth', 'server', 'unknown']) {
      const d = describeError(kind)
      expect(d.kind).toBe(kind)
      expect(d.title).toMatch(/\S/)
      expect(d.message).toMatch(/\S/)
    }
  })

  it('accepts an error as well as a kind', () => {
    expect(describeError(new ApiError({ status: 502, code: 'spotify_unavailable' })).title).toMatch(/spotify/i)
  })

  it('never shows raw status text', () => {
    expect(describeError(new ApiError({ status: 500 })).message).not.toMatch(/500/)
  })
})
