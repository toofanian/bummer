import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react'
import { apiFetch, isSpotifyRateLimited } from './api'

const POLL_INTERVAL_MS = 3000

/**
 * Compare poll data ignoring progress_ms (which changes every poll during playback).
 * Uses JSON.stringify on the rest of the fields so nested objects like `track` are
 * compared by value, not by reference.
 */
function pollDataEqual(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  const { progress_ms: _pa, ...restA } = a
  const { progress_ms: _pb, ...restB } = b
  return JSON.stringify(restA) === JSON.stringify(restB)
}

// A request that never throws: network failures and timeouts come back as null.
async function request(path, options, session) {
  try {
    return await apiFetch(path, options, session)
  } catch {
    return null
  }
}

export function usePlayback(session = null) {
  const [state, setState] = useState({ is_playing: false, track: null, device: null })
  const lastPollDataRef = useRef(null)
  const stateRef = useRef(state)
  useLayoutEffect(() => { stateRef.current = state })
  const sessionRef = useRef(session)
  useLayoutEffect(() => { sessionRef.current = session })
  const hasSession = !!session

  // Reconciliation fetch after a control: Spotify needs a moment to apply it.
  const refreshSoon = useCallback((delayMs = 500) => {
    setTimeout(async () => {
      try {
        const stateRes = await apiFetch('/playback/state', {}, sessionRef.current)
        if (stateRes.ok) {
          const data = await stateRes.json()
          lastPollDataRef.current = data
          setState(prev => ({ ...prev, ...data }))
        }
      } catch { /* the next poll reconciles */ }
    }, delayMs)
  }, [])

  useEffect(() => {
    if (!hasSession) return

    let mounted = true

    async function poll() {
      // Spotify quota/rate limit: skip polls until the backoff ends rather
      // than adding to the request count every few seconds.
      if (isSpotifyRateLimited()) return
      // Nobody is looking (background tab, phone locked): don't spend
      // requests or Spotify quota. A poll runs as soon as it is shown (#232).
      if (document.visibilityState === 'hidden') return
      try {
        const res = await apiFetch('/playback/state', {}, sessionRef.current)
        if (res.ok && mounted) {
          const data = await res.json()
          // Only update state if the polled data actually changed (ignoring progress_ms)
          if (!pollDataEqual(data, lastPollDataRef.current)) {
            lastPollDataRef.current = data
            setState(prev => ({ ...prev, ...data }))
          }
        }
      } catch { /* network error: try again on the next poll */ }
    }

    poll()
    const interval = setInterval(poll, POLL_INTERVAL_MS)
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') poll()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      mounted = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [hasSession])

  const startPlayback = useCallback(async (body) => {
    const res = await request('/playback/play', {
      method: 'PUT',
      body: JSON.stringify(body),
    }, sessionRef.current)

    if (res?.status === 409) {
      const data = await res.json().catch(() => ({}))
      if (data.detail === 'restricted_device') {
        return 'restricted_device'
      }
      setState(prev => ({ ...prev, playError: 'no_device' }))
      setTimeout(() => {
        setState(prev => ({ ...prev, playError: null }))
      }, 1000)
      return 'no_device'
    }

    // Any other failure (network, 5xx, 503 rate limit, ...) is not a play.
    // Don't mark playing or force a state refetch: that blanked Now Playing
    // and let the caller log a play that never happened (#138).
    if (!res?.ok) return 'play_failed'

    setState(prev => ({ ...prev, is_playing: true }))
    refreshSoon()
    return null
  }, [refreshSoon])

  const play = useCallback(
    (contextUri = null) => startPlayback({ context_uri: contextUri }),
    [startPlayback],
  )

  const playTrack = useCallback(
    // With a context (the track's album), the album plays on from that track (#264).
    (trackUri, contextUri = null) => startPlayback(
      contextUri ? { track_uri: trackUri, context_uri: contextUri } : { track_uri: trackUri },
    ),
    [startPlayback],
  )

  const pause = useCallback(async () => {
    const wasPlaying = stateRef.current.is_playing
    setState(prev => ({ ...prev, is_playing: false }))
    const res = await request('/playback/pause', { method: 'PUT' }, sessionRef.current)

    if (res?.status === 409) {
      const data = await res.json().catch(() => ({}))
      return data.detail
    }
    if (!res?.ok) {
      // Didn't pause: put the play state back so the button tells the truth.
      setState(prev => ({ ...prev, is_playing: wasPlaying }))
      return 'pause_failed'
    }

    refreshSoon()
    return null
  }, [refreshSoon])

  // Skip / seek / volume: report failure as 'control_failed', never throw.
  const control = useCallback(async (path, options, { refresh = true } = {}) => {
    const res = await request(path, options, sessionRef.current)
    if (!res?.ok) return 'control_failed'
    if (refresh) refreshSoon()
    return null
  }, [refreshSoon])

  const previousTrack = useCallback(
    () => control('/playback/previous', { method: 'POST' }),
    [control],
  )

  const nextTrack = useCallback(
    () => control('/playback/next', { method: 'POST' }),
    [control],
  )

  const setVolume = useCallback((volumePercent) => control('/playback/volume', {
    method: 'PUT',
    body: JSON.stringify({ volume_percent: volumePercent }),
  }, { refresh: false }), [control])

  const fetchDevices = useCallback(async () => {
    const res = await request('/playback/devices', {}, sessionRef.current)
    if (!res?.ok) return []
    return res.json().catch(() => [])
  }, [])

  const fetchQueue = useCallback(async () => {
    const empty = { currently_playing: null, queue: [] }
    const res = await request('/playback/queue', {}, sessionRef.current)
    if (!res?.ok) return empty
    return res.json().catch(() => empty)
  }, [])

  const transferPlayback = useCallback(async (deviceId) => {
    const payload = { device_id: deviceId }
    const transferRes = await request('/playback/transfer', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, sessionRef.current)
    if (!transferRes) return 'transfer_failed'
    if (!transferRes.ok) {
      const detail = await transferRes.json().catch(() => ({}))
      return detail.detail || 'transfer_failed'
    }
    // Give Spotify time to process the transfer before refreshing state
    await new Promise(resolve => setTimeout(resolve, 500))
    const res = await request('/playback/state', {}, sessionRef.current)
    if (res?.ok) {
      const data = await res.json()
      lastPollDataRef.current = data
      setState(prev => ({ ...prev, ...data }))
    }
    return null
  }, [])

  const seek = useCallback((positionMs) => control('/playback/seek', {
    method: 'PUT',
    body: JSON.stringify({ position_ms: positionMs }),
  }), [control])

  return { state, play, playTrack, pause, previousTrack, nextTrack, setVolume, fetchDevices, fetchQueue, seek, transferPlayback }
}
