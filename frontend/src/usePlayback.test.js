import { renderHook, act } from '@testing-library/react'
import { usePlayback, POLL_PLAYING_MS, POLL_IDLE_MS, POLL_MAX_BACKOFF_MS, TRACK_END_SLACK_MS } from './usePlayback'
import { resetSpotifyRateLimit } from './api'

const PLAYBACK_STATE = {
  is_playing: true,
  track: {
    name: 'Track One',
    album: 'Some Album',
    artists: ['Artist A'],
    progress_ms: 45000,
    duration_ms: 240000,
  },
  device: { id: 'device-id-abc', name: 'My Mac', type: 'Computer', volume_percent: 72 },
}

const IDLE_STATE = { is_playing: false, track: null, device: null }

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn().mockImplementation((url) => {
    if (url.includes('/playback/state')) {
      return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
    }
    return Promise.resolve({ ok: true, status: 204 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  resetSpotifyRateLimit()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('usePlayback', () => {
  it('starts with idle state before first fetch resolves', () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    expect(result.current.state.is_playing).toBe(false)
    expect(result.current.state.track).toBeNull()
    expect(result.current.state.device).toBeNull()
  })

  it('fetches playback state on mount', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    // Flush the initial fetch + state update
    await act(async () => {})

    expect(result.current.state.is_playing).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/state', expect.objectContaining({
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    }))
  })

  it('polls every few seconds while playing, less often while paused (#317)', async () => {
    vi.useFakeTimers()
    let playing = true
    fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      json: async () => (playing ? PLAYBACK_STATE : { ...PLAYBACK_STATE, is_playing: false }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})  // flush initial poll
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    playing = false
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(3)  // sees the pause

    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_IDLE_MS - 1) })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('polls less often when nothing is playing', async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => IDLE_STATE })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(fetchMock).toHaveBeenCalledTimes(1 + 60_000 / POLL_IDLE_MS)
  })

  it('polls just after the current track ends, so the next one shows promptly', async () => {
    vi.useFakeTimers()
    const endingSoon = { ...PLAYBACK_STATE, track: { ...PLAYBACK_STATE.track, progress_ms: 238_000, duration_ms: 240_000 } }
    fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => endingSoon })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(2000 + TRACK_END_SLACK_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('backs off after failed polls and returns to normal once one succeeds', async () => {
    vi.useFakeTimers()
    let down = true
    fetchMock = vi.fn().mockImplementation(async () => {
      if (down) throw new TypeError('Failed to fetch')
      return { ok: true, json: async () => PLAYBACK_STATE }
    })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    // 10 s, then 20, 40, 60, 60 ... instead of every few seconds
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000 + 20_000 + 40_000) })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MAX_BACKOFF_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(5)

    down = false
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MAX_BACKOFF_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(6)
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(7)
  })

  it('polls at once when the window gets focus', async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => IDLE_STATE })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    // and the next poll counts from there
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_IDLE_MS - 1) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('goes back to the playing pace right after a control starts playback', async () => {
    vi.useFakeTimers()
    let playing = false
    fetchMock = vi.fn().mockImplementation(async (url) => {
      if (url.includes('/playback/play')) { playing = true; return { ok: true, status: 204 } }
      return { ok: true, json: async () => (playing ? PLAYBACK_STATE : { ...PLAYBACK_STATE, is_playing: false }) }
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await result.current.play() })
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })  // reconciliation fetch
    const stateCalls = () => fetchMock.mock.calls.filter(([u]) => u.includes('/playback/state')).length
    expect(stateCalls()).toBe(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(stateCalls()).toBe(3)
  })

  it('does not re-render for progress that moves with the clock', async () => {
    vi.useFakeTimers()
    let progress = 45_000
    fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      json: async () => ({ ...PLAYBACK_STATE, track: { ...PLAYBACK_STATE.track, progress_ms: progress } }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    let renders = 0
    const { result } = renderHook(() => { renders++; return usePlayback({ access_token: 'test-jwt' }) })
    await act(async () => {})
    const first = result.current.state
    const rendersAfterFirst = renders

    progress += POLL_PLAYING_MS
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.state).toBe(first)
    expect(renders).toBe(rendersAfterFirst)

    // A seek on another device moves it off the clock: that's news.
    progress = 10_000
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(result.current.state.track.progress_ms).toBe(10_000)
  })

  it('stamps each snapshot with the time it was taken, for the progress bar', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-16T00:00:00Z'))
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(result.current.state.progress_at).toBe(new Date('2026-12-16T00:00:00Z').getTime())
  })

  it('stops polling while Spotify is rate-limiting, then resumes', async () => {
    vi.useFakeTimers()
    let rateLimited = true
    fetchMock = vi.fn().mockImplementation(() => {
      if (rateLimited) {
        return Promise.resolve(new Response(
          JSON.stringify({ code: 'spotify_quota_exceeded', retry_after: 30 }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ))
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})  // flush initial poll and its 503
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // No retry loop while backed off
    await act(async () => { await vi.advanceTimersByTimeAsync(27000) })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    rateLimited = false
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
  })

  it('play() calls PUT /playback/play with context_uri', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.play('spotify:album:abc123')
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/play', expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ context_uri: 'spotify:album:abc123' }),
    }))
  })

  it('play() optimistically sets is_playing to true', async () => {
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.play('spotify:album:abc123')
    })

    expect(result.current.state.is_playing).toBe(true)
  })

  it('pause() calls PUT /playback/pause', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.pause()
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/pause', expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    }))
  })

  it('pause() optimistically sets is_playing to false', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => { await result.current.play('spotify:album:abc123') })
    await act(async () => { await result.current.pause() })

    expect(result.current.state.is_playing).toBe(false)
  })

  it('pause() does a reconciliation state fetch after API call', async () => {
    vi.useFakeTimers()
    const calls = []
    fetchMock = vi.fn().mockImplementation((url) => {
      calls.push(url)
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {}) // flush initial poll

    await act(async () => {
      await result.current.pause()
    })

    // Advance past the reconciliation delay
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })

    const stateCallsAfterPause = calls.filter(
      (u, i) => u.includes('/playback/state') && i > 0
    )
    expect(stateCallsAfterPause.length).toBeGreaterThanOrEqual(1)
  })

  it('pause() returns "no_device" when backend returns 409', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      if (url.includes('/playback/pause')) {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {}) // flush initial poll

    let returnValue
    await act(async () => {
      returnValue = await result.current.pause()
    })

    expect(returnValue).toBe('no_device')
  })

  it('does not crash when fetch throws', async () => {
    fetchMock = vi.fn().mockRejectedValue(new Error('Network error'))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    // Wait a tick to let the rejected promise settle
    await act(async () => {})

    expect(result.current.state.is_playing).toBe(false)
  })

  it('play() returns "no_device" and sets playError when backend returns 409', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.play('spotify:album:abc123')
    })

    expect(returnValue).toBe('no_device')
    expect(result.current.state.playError).toBe('no_device')
  })

  it('play() does not set is_playing to true when backend returns 409', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => { await result.current.play('spotify:album:abc123') })

    expect(result.current.state.is_playing).toBe(false)
  })

  it('play() clears playError to null after 1000ms on 409', async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => { await result.current.play('spotify:album:abc123') })

    expect(result.current.state.playError).toBe('no_device')

    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })

    expect(result.current.state.playError).toBeNull()
  })

  it('playTrack() calls PUT /playback/play with track_uri', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.playTrack('spotify:track:xyz789')
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/play', expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ track_uri: 'spotify:track:xyz789' }),
    }))
  })

  it('playTrack() with an album URI plays the album from that track (#264)', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.playTrack('spotify:track:xyz789', 'spotify:album:abc123')
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/play', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ track_uri: 'spotify:track:xyz789', context_uri: 'spotify:album:abc123' }),
    }))
  })

  it('playTrack() returns "no_device" when backend returns 409', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.playTrack('spotify:track:xyz789')
    })

    expect(returnValue).toBe('no_device')
  })

  it('playTrack() returns null on 204 success', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.playTrack('spotify:track:xyz789')
    })

    expect(returnValue).toBeNull()
  })

  it('play() returns null on 204 success', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.play('spotify:album:abc123')
    })

    expect(returnValue).toBeNull()
  })

  it('previousTrack() calls POST /playback/previous', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.previousTrack()
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/previous', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    }))
  })

  it('nextTrack() calls POST /playback/next', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.nextTrack()
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/next', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    }))
  })

  it('setVolume() calls PUT /playback/volume with volume_percent', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.setVolume(75)
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/volume', expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ volume_percent: 75 }),
    }))
  })

  it('play() returns "restricted_device" when backend returns 409 with detail "restricted_device"', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({
        ok: false,
        status: 409,
        json: async () => ({ detail: 'restricted_device' }),
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.play('spotify:album:abc123')
    })

    expect(returnValue).toBe('restricted_device')
  })

  it('playTrack() returns "restricted_device" when backend returns 409 with detail "restricted_device"', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({
        ok: false,
        status: 409,
        json: async () => ({ detail: 'restricted_device' }),
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.playTrack('spotify:track:xyz789')
    })

    expect(returnValue).toBe('restricted_device')
  })
})

describe('fetchDevices', () => {
  it('returns device list from /playback/devices', async () => {
    const devices = [
      { id: 'abc', name: "Alex's iPhone", type: 'Smartphone', is_active: true },
      { id: 'def', name: 'My Mac', type: 'Computer', is_active: false },
    ]
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/devices')) {
        return Promise.resolve({ ok: true, json: async () => devices })
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returned
    await act(async () => {
      returned = await result.current.fetchDevices()
    })

    expect(returned).toEqual(devices)
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/playback/devices'), expect.anything())
  })

  it('returns empty array when fetch fails', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/devices')) {
        return Promise.resolve({ ok: false })
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returned
    await act(async () => {
      returned = await result.current.fetchDevices()
    })

    expect(returned).toEqual([])
  })
})

describe('seek', () => {
  it('calls PUT /playback/seek with position_ms', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.seek(120000)
    })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/playback/seek', expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ position_ms: 120000 }),
    }))
  })
  it('moves the progress to the new spot at once, before Spotify answers (#417)', async () => {
    let finishSeek
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return new Promise(resolve => { finishSeek = () => resolve({ ok: true, status: 204 }) })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})

    let pending
    act(() => { pending = result.current.seek(120000) })
    expect(result.current.state.track.progress_ms).toBe(120000)
    await act(async () => { finishSeek(); await pending })
  })

  it('puts the old position back when the seek fails (#417)', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: false, status: 500, json: async () => ({}) })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})

    await act(async () => { await result.current.seek(120000) })
    expect(result.current.state.track.progress_ms).toBe(45000)
  })
})

describe('seek hold (#423)', () => {
  it('a state reply with the old position right after a seek does not move the knob back', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await result.current.seek(120000) })
    // The reconciliation fetch 500 ms later still says 45 s (Spotify lagging).
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(result.current.state.track.progress_ms).toBeGreaterThanOrEqual(120000)
  })

  it('quick seeks back and forth end on the last one', async () => {
    vi.useFakeTimers()
    let position = 45000
    fetchMock = vi.fn().mockImplementation((url, opts) => {
      if (url.includes('/playback/seek')) {
        const target = JSON.parse(opts.body).position_ms
        // Spotify applies each seek a little later.
        setTimeout(() => { position = target }, 300)
        return Promise.resolve({ ok: true, status: 204 })
      }
      if (url.includes('/playback/state')) {
        const snap = { ...PLAYBACK_STATE, track: { ...PLAYBACK_STATE.track, progress_ms: position } }
        return Promise.resolve({ ok: true, json: async () => snap })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    for (const target of [200000, 20000, 200000, 20000]) {
      await act(async () => { await result.current.seek(target) })
      await act(async () => { await vi.advanceTimersByTimeAsync(250) })
      expect(Math.abs(result.current.state.track.progress_ms - target)).toBeLessThan(2000)
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(Math.abs(result.current.state.track.progress_ms - 20000)).toBeLessThan(3000)
  })

  it('after the hold, a different position from Spotify (seek elsewhere) wins', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await result.current.seek(120000) })
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    expect(result.current.state.track.progress_ms).toBe(45000)
  })
})

describe('reconciliation fetches', () => {
  it('nextTrack() does a reconciliation state fetch after API call', async () => {
    vi.useFakeTimers()
    const calls = []
    fetchMock = vi.fn().mockImplementation((url) => {
      calls.push(url)
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {}) // flush initial poll

    await act(async () => {
      await result.current.nextTrack()
    })

    await act(async () => { await vi.advanceTimersByTimeAsync(600) })

    const stateCallsAfterNext = calls.filter(
      (u, i) => u.includes('/playback/state') && i > 0
    )
    expect(stateCallsAfterNext.length).toBeGreaterThanOrEqual(1)
  })

  it('previousTrack() does a reconciliation state fetch after API call', async () => {
    vi.useFakeTimers()
    const calls = []
    fetchMock = vi.fn().mockImplementation((url) => {
      calls.push(url)
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {}) // flush initial poll

    await act(async () => {
      await result.current.previousTrack()
    })

    await act(async () => { await vi.advanceTimersByTimeAsync(600) })

    const stateCallsAfterPrev = calls.filter(
      (u, i) => u.includes('/playback/state') && i > 0
    )
    expect(stateCallsAfterPrev.length).toBeGreaterThanOrEqual(1)
  })
})

describe('transferPlayback', () => {
  it('calls PUT /playback/transfer with device_id and then refreshes state', async () => {
    const newState = {
      is_playing: true,
      track: { name: 'Song', album: 'Album', artists: ['Artist'], progress_ms: 0, duration_ms: 200000 },
      device: { id: 'device-id-abc', name: 'My Mac', type: 'Computer', volume_percent: 72 },
    }

    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/transfer')) {
        return Promise.resolve({ ok: true, json: async () => ({}) })
      }
      if (url.includes('/playback/state')) {
        // After transfer, return newState so we can verify refresh
        return Promise.resolve({ ok: true, json: async () => newState })
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    await act(async () => {
      await result.current.transferPlayback('abc123')
    })

    const transferCall = fetchMock.mock.calls.find(c => c[0].includes('/playback/transfer'))
    expect(transferCall).toBeTruthy()
    const body = JSON.parse(transferCall[1].body)
    expect(body.device_id).toBe('abc123')
    expect(transferCall[1].method).toBe('PUT')
  })

  it('returns error string when backend returns 409 with no_device', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/transfer')) {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'no_device' }) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.transferPlayback('abc123')
    })

    expect(returnValue).toBe('no_device')
  })

  it('returns error string when backend returns 409 with restricted_device', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/transfer')) {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ detail: 'restricted_device' }) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.transferPlayback('abc123')
    })

    expect(returnValue).toBe('restricted_device')
  })

  it('returns null on success', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/transfer')) {
        return Promise.resolve({ ok: true, json: async () => ({}) })
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returnValue
    await act(async () => {
      returnValue = await result.current.transferPlayback('abc123')
    })

    expect(returnValue).toBeNull()
  })
})

describe('fetchQueue', () => {
  it('returns queue data from /playback/queue', async () => {
    const queueData = {
      currently_playing: { name: 'Current', artists: ['A'], album: 'Album' },
      queue: [{ name: 'Next', artists: ['B'], album: 'Album2', duration_ms: 200000, uri: 'spotify:track:abc' }],
    }
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/queue')) {
        return Promise.resolve({ ok: true, json: async () => queueData })
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returned
    await act(async () => {
      returned = await result.current.fetchQueue()
    })

    expect(returned).toEqual(queueData)
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/playback/queue'), expect.anything())
  })

  it('returns empty queue when fetch fails', async () => {
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/queue')) {
        return Promise.resolve({ ok: false })
      }
      return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

    let returned
    await act(async () => {
      returned = await result.current.fetchQueue()
    })

    expect(returned).toEqual({ currently_playing: null, queue: [] })
  })

  describe('play failures other than 409 (#138 stale device)', () => {
    function stubPlayFailure(status) {
      fetchMock = vi.fn().mockImplementation((url) => {
        if (url.includes('/playback/state')) {
          return Promise.resolve({ ok: true, json: async () => IDLE_STATE })
        }
        return Promise.resolve({ ok: false, status, json: async () => ({ detail: 'Spotify API error' }) })
      })
      vi.stubGlobal('fetch', fetchMock)
    }

    const stateCalls = () => fetchMock.mock.calls.filter(([url]) => url.includes('/playback/state')).length

    it.each([500, 502])('play() returns "play_failed" on %i and does not mark playing', async (status) => {
      vi.useFakeTimers()
      stubPlayFailure(status)
      const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
      await act(async () => {})
      const before = stateCalls()

      let returnValue
      await act(async () => {
        returnValue = await result.current.play('spotify:album:abc123')
      })
      expect(returnValue).toBe('play_failed')
      expect(result.current.state.is_playing).toBe(false)

      // No forced state refetch that would blank Now Playing
      await act(async () => { await vi.advanceTimersByTimeAsync(600) })
      expect(stateCalls()).toBe(before)
    })

    it('playTrack() returns "play_failed" on 502 and does not mark playing', async () => {
      stubPlayFailure(502)
      const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))

      let returnValue
      await act(async () => {
        returnValue = await result.current.playTrack('spotify:track:t1')
      })
      expect(returnValue).toBe('play_failed')
      expect(result.current.state.is_playing).toBe(false)
    })
  })
})

describe('usePlayback failures (#236)', () => {
  function failing(pathPart, how) {
    fetchMock.mockImplementation((url) => {
      if (url.includes(pathPart)) {
        if (how === 'network') return Promise.reject(new TypeError('Failed to fetch'))
        return Promise.resolve(new Response(JSON.stringify({ code: 'spotify_unavailable' }), { status: 502 }))
      }
      if (url.includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
  }

  it.each(['network', 'http'])('play() returns play_failed on a %s failure instead of throwing', async (how) => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    failing('/playback/play', how)
    let err
    await act(async () => { err = await result.current.play('spotify:album:x') })
    expect(err).toBe('play_failed')
  })

  it('playTrack() returns play_failed on a network failure', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    failing('/playback/play', 'network')
    let err
    await act(async () => { err = await result.current.playTrack('spotify:track:x') })
    expect(err).toBe('play_failed')
  })

  it.each(['network', 'http'])('pause() rolls back is_playing and returns pause_failed on a %s failure', async (how) => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    expect(result.current.state.is_playing).toBe(true)
    failing('/playback/pause', how)
    let err
    await act(async () => { err = await result.current.pause() })
    expect(err).toBe('pause_failed')
    expect(result.current.state.is_playing).toBe(true)
  })

  it.each([
    ['previousTrack', '/playback/previous', []],
    ['nextTrack', '/playback/next', []],
    ['seek', '/playback/seek', [1000]],
    ['setVolume', '/playback/volume', [50]],
  ])('%s() returns control_failed instead of throwing', async (fn, path, args) => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    for (const how of ['network', 'http']) {
      failing(path, how)
      let err
      await act(async () => { err = await result.current[fn](...args) })
      expect(err).toBe('control_failed')
    }
  })

  it('transferPlayback() returns transfer_failed on a network failure', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    failing('/playback/transfer', 'network')
    let err
    await act(async () => { err = await result.current.transferPlayback('dev') })
    expect(err).toBe('transfer_failed')
  })

  it('fetchDevices() and fetchQueue() fall back to empty results on a network failure', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 't' }))
    await act(async () => {})
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(result.current.fetchDevices()).resolves.toEqual([])
    await expect(result.current.fetchQueue()).resolves.toEqual({ currently_playing: null, queue: [] })
  })
})

describe('polling while the page is hidden (#232)', () => {
  function setHidden(hidden) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  afterEach(() => setHidden(false))

  it('skips polls while hidden and polls at once when the page is shown again', async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => IDLE_STATE })
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => { setHidden(true) })
    await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => { setHidden(false) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('optimistic skip (#344)', () => {
  it('nextTrack(guess) shows the guessed track at once, before Spotify answers', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(result.current.state.track.name).toBe('Track One')
    let resolveNext
    fetchMock.mockImplementation((url) => {
      if (url.includes('/playback/next')) return new Promise(r => { resolveNext = r })
      return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
    })
    act(() => { result.current.nextTrack({ name: 'Track Two', duration_ms: 1000, progress_ms: 0 }) })
    expect(result.current.state.track.name).toBe('Track Two')
    expect(result.current.state.track.progress_ms).toBe(0)
    expect(result.current.state.track.album).toBe('Some Album')
    await act(async () => { resolveNext({ ok: true, status: 204 }) })
  })

  it('a failed skip puts the track back', async () => {
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    fetchMock.mockImplementation((url) => {
      if (url.includes('/playback/next')) return Promise.resolve({ ok: false, status: 500 })
      return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
    })
    await act(async () => { await result.current.nextTrack({ name: 'Track Two', progress_ms: 0 }) })
    expect(result.current.state.track.name).toBe('Track One')
  })
})

describe('quick skips in a row (#413)', () => {
  const T1 = { ...PLAYBACK_STATE, track: { ...PLAYBACK_STATE.track, service_id: 't1' } }
  const at = name => ({ ...T1, track: { ...T1.track, service_id: name.toLowerCase().replace('track ', 't'), name, progress_ms: 0 } })
  const guess = n => ({ service_id: `t${n}`, name: `Track ${['', 'One', 'Two', 'Three'][n]}`, progress_ms: 0 })

  it('a snapshot from before the skips landed does not flip the title back', async () => {
    vi.useFakeTimers()
    let snapshot = T1
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) return Promise.resolve({ ok: true, json: async () => snapshot })
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await result.current.nextTrack(guess(2)) })
    await act(async () => { await result.current.nextTrack(guess(3)) })
    expect(result.current.state.track.name).toBe('Track Three')
    // Spotify has only caught up with the first skip so far.
    snapshot = at('Track Two')
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(result.current.state.track.name).toBe('Track Three')
    // Now it reports the last one: from here snapshots count again.
    snapshot = at('Track Three')
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(result.current.state.track.name).toBe('Track Three')
    snapshot = at('Track One')
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    expect(result.current.state.track.name).toBe('Track One')
  })

  it('if Spotify never reports the guessed track, the next snapshot wins after a few seconds', async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/state')) return Promise.resolve({ ok: true, json: async () => T1 })
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    await act(async () => { await result.current.nextTrack(guess(2)) })
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(result.current.state.track.name).toBe('Track Two')
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    expect(result.current.state.track.name).toBe('Track One')
  })

  it('an earlier skip failing does not undo a later one', async () => {
    let failFirst
    fetchMock = vi.fn().mockImplementation((url) => {
      if (url.includes('/playback/next') && !failFirst) return new Promise(r => { failFirst = () => r({ ok: false, status: 500 }) })
      if (url.includes('/playback/state')) return Promise.resolve({ ok: true, json: async () => T1 })
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    let first
    act(() => { first = result.current.nextTrack(guess(2)) })
    await act(async () => { await result.current.nextTrack(guess(3)) })
    await act(async () => { failFirst(); await first })
    expect(result.current.state.track.name).toBe('Track Three')
  })
})

// #533: each poll used to be one backend function invocation (Vercel Hobby
// includes 1M a month). With `direct`, the browser asks Spotify itself.
describe('usePlayback, polling Spotify directly', () => {
  const SPOTIFY_STATE = {
    is_playing: true,
    progress_ms: 45000,
    device: { id: 'device-id-abc', name: 'My Mac', type: 'Computer', volume_percent: 72 },
    item: { id: 't1', name: 'Track One', duration_ms: 240000, artists: [{ name: 'Artist A' }], album: { id: 'a1', name: 'Some Album', images: [] } },
  }
  const spotifyCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith('https://api.spotify.com/'))
  const backendStateCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('/playback/state'))

  beforeEach(async () => {
    const { resetDirectPlayback } = await import('./lib/spotifyDirect')
    resetDirectPlayback()
    localStorage.setItem('spotify_access_token', 'sp-token')
    localStorage.setItem('spotify_expires_at', String(Date.now() + 3_600_000))
    fetchMock = vi.fn().mockImplementation((url) => {
      if (String(url) === 'https://api.spotify.com/v1/me/player') {
        return Promise.resolve(new Response(JSON.stringify(SPOTIFY_STATE), { status: 200 }))
      }
      if (String(url).includes('/playback/state')) {
        return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      }
      return Promise.resolve({ ok: true, status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => localStorage.clear())

  it('polls Spotify, not the backend', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }, { direct: true }))
    await act(async () => {})
    expect(result.current.state.track.name).toBe('Track One')
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_PLAYING_MS) })
    expect(spotifyCalls().length).toBe(2)
    expect(backendStateCalls().length).toBe(0)
  })

  it('falls back to the backend when Spotify will not take the token', async () => {
    fetchMock.mockImplementation((url) => {
      if (String(url).startsWith('https://api.spotify.com/')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (String(url).includes('/auth/refresh-spotify-token')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (String(url).includes('/playback/state')) return Promise.resolve({ ok: true, json: async () => PLAYBACK_STATE })
      return Promise.resolve({ ok: true, status: 204 })
    })
    const { result } = renderHook(() => usePlayback({ access_token: 'test-jwt' }, { direct: true }))
    await act(async () => {})
    await act(async () => {})
    expect(backendStateCalls().length).toBe(1)
    expect(result.current.state.track.name).toBe('Track One')
  })

  it('without `direct` it keeps using the backend', async () => {
    renderHook(() => usePlayback({ access_token: 'test-jwt' }))
    await act(async () => {})
    expect(spotifyCalls().length).toBe(0)
    expect(backendStateCalls().length).toBe(1)
  })
})
