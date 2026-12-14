// Demo-mode failure simulation (#236): preview the app's error, offline and
// slow states without breaking anything real. Pick a mode from the demo
// badge, or add ?simulate=<mode> to a preview URL; it sticks for the tab.

export const SIMULATIONS = [
  { id: 'none', label: 'Nothing broken' },
  { id: 'spotify_down', label: 'Spotify down' },
  { id: 'rate_limited', label: 'Spotify rate limit' },
  { id: 'server_error', label: 'Server error' },
  { id: 'saves_fail', label: 'Saves fail' },
  { id: 'offline', label: 'Offline' },
  { id: 'slow', label: 'Slow network' },
]

export const SIMULATE_KEY = 'bummer_demo_simulate'
export const SLOW_DELAY_MS = 4000

const MODES = new Set(SIMULATIONS.map(s => s.id))

export function resolveSimulation({ search = '', storage } = {}) {
  const param = new URLSearchParams(search).get('simulate')
  try {
    if (param !== null) {
      if (MODES.has(param) && param !== 'none') storage?.setItem(SIMULATE_KEY, param)
      else storage?.removeItem(SIMULATE_KEY)
    }
    const stored = storage?.getItem(SIMULATE_KEY)
    return MODES.has(stored) ? stored : 'none'
  } catch {
    return MODES.has(param) ? param : 'none'
  }
}

// Routes that call Spotify in the real backend.
function spotifyBacked(method, path) {
  const p = path.split('?')[0]
  return (
    p.startsWith('/playback/') ||
    (p === '/library/sync' && method === 'POST') ||
    /^\/library\/albums\/[^/]+\/tracks$/.test(p) ||
    p === '/library/artist-images' ||
    p.startsWith('/digest/')
  )
}

const fail = (status, code, detail, extra = {}) => ({ status, body: { detail, code, ...extra } })

/**
 * What the backend would answer under `mode`, or null to answer normally.
 * 'network' means the request never reached the server.
 */
export function simulatedFailure(mode, method, path) {
  const p = path.split('?')[0]
  switch (mode) {
    case 'offline':
      return 'network'
    case 'server_error':
      return fail(500, 'server_error', 'Something went wrong on our end.')
    case 'spotify_down':
      return spotifyBacked(method, p)
        ? fail(502, 'spotify_unavailable', "Spotify isn't responding. Try again shortly.")
        : null
    case 'rate_limited':
      return spotifyBacked(method, p)
        ? fail(503, 'spotify_rate_limited', 'Spotify is rate-limiting requests. Try again later.', { retry_after: 60 })
        : null
    case 'saves_fail': {
      const isWrite = !['GET', 'HEAD'].includes(method)
      const exempt = p.startsWith('/library/sync') || p.startsWith('/playback/')
      return isWrite && !exempt ? fail(500, 'server_error', 'Something went wrong on our end.') : null
    }
    default:
      return null
  }
}
