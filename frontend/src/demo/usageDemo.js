// Made-up app health stats for the demo account's dashboard (#508): about
// 1,000 invented people over 30 days, so the dashboard can be reviewed in a
// preview. Same shapes as GET /admin/health and /admin/health/people/{id}
// (public.usage_dashboard / usage_person). Seeded, so a reload shows the same
// numbers. Every id starts "de11" (demo) so it can't pass for a real one.

const DAY = 86400000
const HOUR = 3600000
const ACCOUNTS = 1000

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function demoId(i) {
  const hex = (i * 2654435761 >>> 0).toString(16).padStart(8, '0')
  return `de11${hex.slice(0, 4)}-0000-4000-8000-${hex}${String(i).padStart(4, '0')}`
}

const ROUTES = [
  // route, calls per active person per day, avg ms, slow share
  ['GET /playback/state', 140, 180, 0.002],
  ['GET /startup', 4, 820, 0.08],
  ['POST /home/history/sync', 9, 640, 0.03],
  ['POST /library/sync', 1.2, 2300, 0.42],
  ['PUT /playback/play', 3.5, 410, 0.02],
  ['GET /library/albums/{album_id}/tracks', 5, 520, 0.03],
  ['GET /library/albums/{album_id}/stats', 5, 160, 0],
  ['POST /collections/{collection_id}/albums', 1.6, 210, 0],
  ['DELETE /collections/{collection_id}/albums/{album_id}', 0.3, 190, 0],
  ['POST /collections', 0.4, 230, 0],
  ['PUT /metadata/{album_id}/rotation', 1.1, 200, 0],
  ['GET /library/spotify-search', 1.4, 950, 0.12],
  ['POST /library/albums', 0.5, 380, 0.01],
  ['DELETE /library/albums/{album_key}', 0.1, 300, 0],
  ['PUT /playback/transfer', 0.6, 700, 0.06],
  ['POST /playback/next', 2.2, 260, 0],
  ['GET /digest/history', 0.8, 430, 0.02],
  ['GET /home', 3.1, 610, 0.04],
  ['POST /library/label-logos', 0.4, 1900, 0.35],
  ['GET /export', 0.02, 1200, 0.1],
  ['PUT /labels/aliases/{raw_key}', 0.05, 220, 0],
  ['POST /folders', 0.06, 210, 0],
]

const SCREENS = [
  ['home', 0.92, 3.1], ['library-albums', 0.88, 4.2], ['album', 0.81, 6.3],
  ['now-playing', 0.62, 2.4], ['library-search', 0.44, 1.6], ['digest', 0.38, 0.9],
  ['library-artists', 0.33, 1.1], ['artist', 0.31, 1.4], ['settings', 0.27, 0.5],
  ['library-labels', 0.18, 0.7], ['label', 0.14, 0.8], ['folder-manager', 0.03, 0.2],
]

const ERRORS = [
  // key, people, times, route
  ['spotify_reauth_required', 41, 96, 'GET /playback/state'],
  ['spotify_unavailable', 33, 212, 'GET /library/albums/{album_id}/tracks'],
  ['timeout', 27, 58, 'POST /library/sync'],
  ['sync_failed', 22, 31, 'library'],
  ['network', 64, 340, 'GET /playback/state'],
  ['crash:TypeError', 9, 14, 'render'],
  ['spotify_rate_limited', 6, 19, 'GET /library/spotify-search'],
  ['server_error', 5, 7, 'POST /collections/{collection_id}/albums'],
  ['http_404', 3, 4, 'PUT /playback/play'],
]

function scale(stats, days) {
  return Math.max(1, Math.round(stats * Math.min(1, 0.25 + days / 40)))
}

export function demoHealth(days = 7, nowMs = Date.now()) {
  const d = Math.min(Math.max(Number(days) || 7, 1), 30)
  const r = rng(508)
  const today = new Date(nowMs)
  today.setUTCHours(0, 0, 0, 0)

  // Sign-ups grow after a launch two weeks ago; active follows.
  const daily = []
  let accounts = 120
  for (let i = 29; i >= 0; i--) {
    const day = new Date(today.getTime() - i * DAY)
    const launch = i <= 15 ? 1 : 0
    const signups = Math.round((launch ? 38 + (15 - i) * 2.2 : 4) * (0.75 + r() * 0.5))
    accounts += signups
    const weekend = [0, 6].includes(day.getUTCDay()) ? 1.18 : 1
    const active = Math.round(Math.min(accounts * 0.31, accounts) * weekend * (0.9 + r() * 0.2))
    daily.push({ date: day.toISOString().slice(0, 10), active, signups })
  }
  const scaleTo = ACCOUNTS / accounts
  for (const row of daily) {
    row.active = Math.round(row.active * scaleTo)
    row.signups = Math.round(row.signups * scaleTo)
  }
  const recent = daily.slice(-d)
  const signedUp = recent.reduce((n, x) => n + x.signups, 0)
  const activeDay = daily[daily.length - 1].active
  const wau = Math.round(activeDay * 2.3)
  const mau = Math.round(activeDay * 3.4)
  const activeInPeriod = d >= 30 ? mau : d >= 7 ? wau : activeDay

  const funnel = {
    signed_up: signedUp,
    connected: Math.round(signedUp * 0.58),
    has_music: Math.round(signedUp * 0.71),
    played: Math.round(signedUp * 0.44),
    organized: Math.round(signedUp * 0.29),
    returned: Math.round(signedUp * (d === 1 ? 0 : 0.36)),
  }
  const stuck = Math.round(signedUp * 0.22)
  const setup_stops = {
    why: Math.round(stuck * 0.12),
    login: Math.round(stuck * 0.18),
    create: Math.round(stuck * 0.41),
    client_id: Math.round(stuck * 0.21),
    connect: Math.round(stuck * 0.08),
  }

  const routes = ROUTES.map(([route, perDay, avg, slowShare]) => {
    const calls = Math.round(perDay * activeDay * d * (0.85 + r() * 0.3))
    const people = Math.min(activeInPeriod, Math.round(activeInPeriod * Math.min(1, perDay / 2.2) * (0.8 + r() * 0.2)))
    return {
      route,
      people,
      calls,
      avg_ms: Math.round(avg * (0.9 + r() * 0.2)),
      slow: Math.round(calls * slowShare),
      failed: Math.round(calls * (route === 'GET /playback/state' ? 0.0009 : 0.004) * r()),
    }
  }).sort((a, b) => b.calls - a.calls)

  const screens = SCREENS.map(([screen, reach, perPerson]) => {
    const people = Math.round(activeInPeriod * reach)
    return { screen, people, opens: Math.round(people * perPerson * Math.max(1, d / 3)) }
  })

  const errors = ERRORS.map(([key, people, times, route], i) => ({
    key,
    people: scale(people, d),
    times: scale(times, d),
    last_at: new Date(nowMs - (i * 37 + 4) * 60000 * (1 + r() * 3)).toISOString(),
    route,
  })).sort((a, b) => b.people - a.people || b.times - a.times)

  const people = []
  for (let i = 0; i < 25; i++) {
    const err = ERRORS[Math.floor(r() * ERRORS.length)]
    people.push({
      id: demoId(i + 1),
      problems: Math.max(2, Math.round(30 / (i + 1) + r() * 4)),
      last_at: new Date(nowMs - (i * 53 + 2) * 60000).toISOString(),
      last_key: err[0],
      device: r() < 0.68 ? 'phone' : 'desktop',
    })
  }
  people.sort((a, b) => b.problems - a.problems)

  const phone = Math.round(activeInPeriod * 0.68)
  return {
    days: d,
    generated_at: new Date(nowMs).toISOString(),
    accounts: ACCOUNTS,
    active: { day: activeDay, week: wau, month: mau },
    daily,
    funnel,
    setup_stops,
    errors,
    routes,
    screens,
    devices: { phone, desktop: activeInPeriod - phone + Math.round(activeInPeriod * 0.07) },
    sync: {
      runs: Math.round(activeDay * d * 1.2),
      failed: scale(31, d),
      median_ms: 3100,
      p90_ms: 11800,
      largest: 6400,
    },
    connections: {
      connected: Math.round(ACCOUNTS * 0.56),
      reconnect_people: scale(41, d),
      rate_limited_people: scale(6, d),
    },
    people,
  }
}

// One made-up person's last steps: open, browse, a failure, a retry.
export function demoPerson(id, nowMs = Date.now()) {
  const n = [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0)
  const r = rng(n)
  const device = r() < 0.68 ? 'phone' : 'desktop'
  const build = 'demo-1.4.0'
  const out = []
  let t = nowMs - (2 + Math.floor(r() * 50)) * 60000
  const add = (minsBack, e) => {
    t -= minsBack * 60000
    out.push({ at: new Date(t).toISOString(), status: null, code: null, ms: null, count: null, device, build, ...e })
  }
  add(0, { kind: 'api', name: 'GET /library/albums/{album_id}/tracks', status: 502, code: 'spotify_unavailable', ms: 30000 })
  add(1, { kind: 'view', name: 'album' })
  add(1, { kind: 'calls', name: 'GET /playback/state', count: 14, ms: 2650 })
  add(2, { kind: 'api', name: 'PUT /playback/play', status: 200, ms: 2210 })
  add(1, { kind: 'view', name: 'library-albums' })
  add(3, { kind: 'sync', name: 'library', code: r() < 0.5 ? 'failed' : 'ok', ms: 8400, count: 1200 })
  add(0, { kind: 'api', name: 'POST /library/sync', status: 0, code: 'timeout', ms: 30000 })
  add(1, { kind: 'view', name: 'home' })
  add(0, { kind: 'open', name: 'app' })
  add(9 * 60, { kind: 'api', name: 'GET /playback/state', status: 401, code: 'spotify_reauth_required', ms: 140 })
  add(2, { kind: 'view', name: 'now-playing' })
  add(0, { kind: 'open', name: 'app' })
  return out
}

export { HOUR }
