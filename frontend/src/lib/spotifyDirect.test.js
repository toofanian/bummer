import { fetchPlaybackDirect, shapePlayback, resetDirectPlayback } from './spotifyDirect'
import { resetSpotifyRateLimit, spotifyRateLimitedUntil } from '../api'

const SESSION = { access_token: 'supabase-jwt' }
const PLAYER = 'https://api.spotify.com/v1/me/player'

const SPOTIFY_STATE = {
  is_playing: true,
  progress_ms: 1234,
  context: { uri: 'spotify:album:alb1' },
  device: { id: 'dev1', name: 'Phone', type: 'Smartphone', volume_percent: 40 },
  item: {
    id: 'trk-relinked',
    linked_from: { id: 'trk1' },
    name: 'Song',
    duration_ms: 200000,
    artists: [{ name: 'A' }, { name: 'B' }],
    album: { id: 'alb1', name: 'Album', images: [{ url: 'http://img/big' }, { url: 'http://img/small' }] },
  },
}

function json(status, body, headers = {}) {
  return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status, headers }))
}

let fetchMock
beforeEach(() => {
  localStorage.clear()
  resetDirectPlayback()
  resetSpotifyRateLimit()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function storeToken(token = 'spotify-token', inMs = 3_600_000) {
  localStorage.setItem('spotify_access_token', token)
  localStorage.setItem('spotify_expires_at', String(Date.now() + inMs))
}

describe('shapePlayback', () => {
  it('matches what GET /playback/state answers', () => {
    expect(shapePlayback(SPOTIFY_STATE)).toEqual({
      is_playing: true,
      context_uri: 'spotify:album:alb1',
      track: {
        service_id: 'trk-relinked',
        linked_from_service_id: 'trk1',
        name: 'Song',
        album: 'Album',
        album_service_id: 'alb1',
        artists: ['A', 'B'],
        progress_ms: 1234,
        duration_ms: 200000,
        image_url: 'http://img/big',
      },
      device: { id: 'dev1', name: 'Phone', type: 'Smartphone', volume_percent: 40 },
    })
  })

  it('nothing playing is the idle state', () => {
    const idle = { is_playing: false, context_uri: null, track: null, device: null }
    expect(shapePlayback(null)).toEqual(idle)
    expect(shapePlayback({ is_playing: false, item: null })).toEqual(idle)
  })
})

describe('fetchPlaybackDirect', () => {
  it('asks Spotify itself with the stored token, not the backend', async () => {
    storeToken()
    fetchMock.mockImplementation(() => json(200, SPOTIFY_STATE))
    const result = await fetchPlaybackDirect(SESSION)
    expect(result.data.track.name).toBe('Song')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(PLAYER)
    expect(init.headers.Authorization).toBe('Bearer spotify-token')
  })

  it('204 (no active device) is the idle state', async () => {
    storeToken()
    fetchMock.mockImplementation(() => json(204))
    const result = await fetchPlaybackDirect(SESSION)
    expect(result.data).toEqual({ is_playing: false, context_uri: null, track: null, device: null })
  })

  it('gets a fresh token from the backend when the stored one has expired', async () => {
    storeToken('old', -1000)
    fetchMock.mockImplementation((url) => {
      if (String(url).includes('/auth/refresh-spotify-token')) {
        return json(200, { access_token: 'fresh', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
      }
      return json(200, SPOTIFY_STATE)
    })
    const result = await fetchPlaybackDirect(SESSION)
    expect(result.data.is_playing).toBe(true)
    const spotifyCall = fetchMock.mock.calls.find(([u]) => u === PLAYER)
    expect(spotifyCall[1].headers.Authorization).toBe('Bearer fresh')
    expect(localStorage.getItem('spotify_access_token')).toBe('fresh')
  })

  it('a rejected token is swapped once, then the backend route takes over', async () => {
    storeToken('revoked')
    fetchMock.mockImplementation((url) => {
      if (String(url).includes('/auth/refresh-spotify-token')) {
        return json(200, { access_token: 'revoked', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
      }
      return json(401, { error: { status: 401 } })
    })
    expect(await fetchPlaybackDirect(SESSION)).toBeNull()
  })

  it('no token to be had means the backend route takes over', async () => {
    fetchMock.mockImplementation(() => json(401, { code: 'spotify_reauth_required' }))
    expect(await fetchPlaybackDirect(SESSION)).toBeNull()
  })

  it('a Spotify rate limit backs every poll off', async () => {
    storeToken()
    fetchMock.mockImplementation(() => json(429, {}, { 'Retry-After': '30' }))
    const before = Date.now()
    const result = await fetchPlaybackDirect(SESSION)
    expect(result).toEqual({ failed: true })
    expect(spotifyRateLimitedUntil()).toBeGreaterThanOrEqual(before + 30_000)
  })

  it('a Spotify outage is a failed poll, not a fallback', async () => {
    storeToken()
    fetchMock.mockImplementation(() => json(503, {}))
    expect(await fetchPlaybackDirect(SESSION)).toEqual({ failed: true })
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await fetchPlaybackDirect(SESSION)).toEqual({ failed: true })
  })

  it('concurrent polls share one token refresh', async () => {
    let refreshes = 0
    fetchMock.mockImplementation((url) => {
      if (String(url).includes('/auth/refresh-spotify-token')) {
        refreshes++
        return json(200, { access_token: 'fresh', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
      }
      return json(200, SPOTIFY_STATE)
    })
    await Promise.all([fetchPlaybackDirect(SESSION), fetchPlaybackDirect(SESSION)])
    expect(refreshes).toBe(1)
  })
})
