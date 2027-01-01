// App health stats (#508). Small, anonymous events batched to POST /usage
// for the owner's dashboard. What may be sent is fixed (backend/usage.py
// checks it again): screen names, backend route patterns with counts and
// timings, failed or slow calls (status and error code), crash error types,
// library sync time and size. Never album names, tags, labels or anything
// typed.
//
// Rules: nothing is sent until /startup says collection is on (`usage.collect`,
// the USAGE_STATS switch); it never throws, never retries, never blocks the
// app, and it holds at most MAX_QUEUE events.

import { routePattern } from './usageRoutes'

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
export const FLUSH_MS = 60_000
export const SLOW_MS = 1500
const CRASH_FLUSH_MS = 2000
const MAX_QUEUE = 200
const MAX_BATCH = 50

let enabled = null // null: not known yet; true/false once /startup answers
let session = null
let queue = []
let calls = new Map()
let lastScreen = null
let timer = null
let listening = false

function build() {
  try {
    return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__.slice(0, 20) : 'dev'
  } catch {
    return 'dev'
  }
}

function device() {
  try {
    return window.matchMedia('(max-width: 768px)').matches ? 'phone' : 'desktop'
  } catch {
    return 'desktop'
  }
}

function push(event) {
  if (enabled === false) return
  queue.push({ ...event, t: Date.now() })
  if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE)
}

function schedule(ms = FLUSH_MS) {
  if (!enabled || timer) return
  timer = setTimeout(() => {
    timer = null
    flushUsage()
  }, ms)
}

function onHidden() {
  if (document.visibilityState === 'hidden') flushUsage({ keepalive: true })
}

function onWindowError(e) {
  recordCrash(e?.error, 'script')
}

function onRejection(e) {
  recordCrash(e?.reason, 'promise')
}

function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', onHidden)
  window.addEventListener('error', onWindowError)
  window.addEventListener('unhandledrejection', onRejection)
}

export function configureUsage(flags) {
  try {
    if (enabled !== null) return
    enabled = flags?.collect === true
    if (!enabled) {
      queue = []
      calls = new Map()
      return
    }
    listen()
    if (queue.length || calls.size) schedule()
  } catch { /* never */ }
}

export function setUsageSession(next) {
  session = next?.access_token ? next : null
}

export function recordOpen() {
  try { push({ kind: 'open', name: 'app' }); schedule() } catch { /* never */ }
}

export function recordView(screen) {
  try {
    if (!screen || screen === lastScreen) return
    lastScreen = screen
    push({ kind: 'view', name: screen })
    schedule()
  } catch { /* never */ }
}

export function recordCall({ method, path, status, ms, code = null }) {
  try {
    if (enabled === false) return
    const route = routePattern(method, path)
    if (!route) return
    const time = Math.max(0, Math.round(ms || 0))
    const roll = calls.get(route) ?? { count: 0, ms: 0 }
    roll.count += 1
    roll.ms += time
    calls.set(route, roll)
    if (status === 0 || status >= 400 || time >= SLOW_MS) {
      push({ kind: 'api', name: route, status, code, ms: time })
    }
    schedule()
  } catch { /* never */ }
}

// A fetch Response: failed ones carry the app's error code in their body.
export async function recordResponse(method, path, res, ms) {
  try {
    if (enabled === false) return
    let code = null
    if (res?.status >= 400 && typeof res.clone === 'function') {
      try {
        const body = await res.clone().json()
        if (typeof body?.code === 'string') code = body.code
      } catch { /* not JSON */ }
    }
    recordCall({ method, path, status: res?.status ?? 0, ms, code })
  } catch { /* never */ }
}

export function recordCrash(error, where) {
  try {
    const name = typeof error?.name === 'string' && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error'
    push({ kind: 'crash', name, code: where })
    if (enabled) {
      clearTimeout(timer)
      timer = null
      schedule(CRASH_FLUSH_MS)
    }
  } catch { /* never */ }
}

export function recordSync({ ok, ms, count }) {
  try {
    push({ kind: 'sync', name: 'library', code: ok ? 'ok' : 'failed', ms: Math.round(ms || 0), count: count ?? null })
    schedule()
  } catch { /* never */ }
}

export async function flushUsage({ keepalive = false } = {}) {
  try {
    if (!enabled || !session) return
    const now = Date.now()
    const rolled = [...calls].map(([name, r]) => ({ kind: 'calls', name, count: r.count, ms: r.ms, t: now }))
    const pending = [...queue, ...rolled]
    if (!pending.length) return
    const batch = pending.slice(0, MAX_BATCH)
    queue = pending.slice(MAX_BATCH).filter(e => e.kind !== 'calls')
    // Rollups past the batch go back to the counter for next time.
    calls = new Map()
    for (const e of pending.slice(MAX_BATCH)) if (e.kind === 'calls') calls.set(e.name, { count: e.count, ms: e.ms })
    const events = batch.map(({ t, ...e }) => ({ ...e, ago: Math.max(0, Math.round((now - t) / 1000)) }))
    if (queue.length || calls.size) schedule()
    await fetch(`${API}/usage`, {
      method: 'POST',
      keepalive,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ device: device(), build: build(), events }),
    }).catch(() => {})
  } catch { /* never */ }
}

// Tests: module state outlives a test.
export function resetUsage() {
  clearTimeout(timer)
  timer = null
  enabled = null
  session = null
  queue = []
  calls = new Map()
  lastScreen = null
}
