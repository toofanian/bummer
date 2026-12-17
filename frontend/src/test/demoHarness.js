// Shared harness for App-level flow tests: the real App wired to the
// in-browser demo backend (src/demo/backend.js) instead of hand-written
// fetch mocks, so tests exercise real request/response shapes and seed data.
//
// Usage in a test file (vi.mock must stay in the test file, it is hoisted):
//
//   const demo = vi.hoisted(() => ({ backend: null }))
//   vi.mock('./supabaseClient', async () => {
//     const { createDemoBackend } = await import('./demo/backend')
//     const { createDemoSupabase } = await import('./demo/install')
//     demo.backend = createDemoBackend({ storage: null })
//     return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
//   })
//   beforeEach(() => { harness = installDemoFetch(demo.backend) })
//   afterEach(() => harness.restore())
//
// harness.fail(method, pathPattern, status?, detail?, { times }?) makes
// matching requests fail (status 'network' throws like a dropped connection);
// harness.calls lists every request as { method, path, body }.

import { createDemoFetch } from '../demo/install'

export const API_BASE = 'http://127.0.0.1:8000'

// GET /startup (#317) answers what these routes answer, one part each. A
// failure injected on one of them fails that part of /startup the way the
// server does (null), or, with status 200, answers it with the given body.
const STARTUP_PARTS = [
  ['library', '/library/albums', b => b],
  ['collections', '/collections', b => b],
  ['album_index', '/collections/album-index', b => b?.collections],
  ['collection_folders', '/collection-folders', b => b],
  ['folders', '/folders', b => b],
  ['label_aliases', '/labels/aliases', b => b?.aliases],
  ['listen_counts', '/library/listen-counts', b => b?.counts],
]

export function installDemoFetch(backend) {
  backend.reset()
  const realFetch = globalThis.fetch
  const calls = []
  const failures = []
  const demoFetch = createDemoFetch({
    backend,
    apiBase: API_BASE,
    realFetch: () => Promise.reject(new Error('flow tests must not reach the network')),
    delayMs: 0,
  })

  const findFailure = (method, path) =>
    failures.find(f => f.method === method && f.pattern.test(path) && f.times !== 0)

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost/')
    const path = url.pathname
    const method = (init.method || 'GET').toUpperCase()
    let body = null
    if (typeof init.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ method, path, body })
    if (method === 'GET' && path === '/startup' && !findFailure(method, path)) {
      const res = await demoFetch(input, init)
      const startup = await res.json()
      for (const [key, partPath, pick] of STARTUP_PARTS) {
        const failure = findFailure('GET', partPath)
        if (!failure) continue
        if (failure.times > 0) failure.times--
        startup[key] = failure.status === 200 ? pick(failure.detail) : null
      }
      return new Response(JSON.stringify(startup), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    const failure = findFailure(method, path)
    if (failure) {
      if (failure.times > 0) failure.times--
      if (failure.status === 'network') throw new TypeError('Failed to fetch')
      const payload = typeof failure.detail === 'object' ? failure.detail : { detail: failure.detail }
      return new Response(JSON.stringify(payload), {
        status: failure.status,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return demoFetch(input, init)
  }

  return {
    calls,
    // detail: a string for { detail }, or an object used as the whole body.
    // times: how many matching requests fail (default: all of them).
    fail(method, pattern, status = 500, detail = 'Injected failure', { times = -1 } = {}) {
      const re = pattern instanceof RegExp ? pattern : new RegExp(`^${pattern}$`)
      failures.push({ method: method.toUpperCase(), pattern: re, status, detail, times })
    },
    clearFailures() { failures.length = 0 },
    callsTo(method, pattern) {
      const re = pattern instanceof RegExp ? pattern : new RegExp(`^${pattern}$`)
      return calls.filter(c => c.method === method.toUpperCase() && re.test(c.path))
    },
    restore() { globalThis.fetch = realFetch },
  }
}
