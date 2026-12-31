import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react'
import { apiFetch, spotifyRateLimitedUntil } from './api'
import { fetchPlaybackDirect } from './lib/spotifyDirect'

// Adaptive polling (#317). Spotify is asked often only while music plays;
// paused or idle, a change made elsewhere (the phone) shows within
// POLL_IDLE_MS, and at once when this window gets focus or is shown again.
export const POLL_PLAYING_MS = 5_000
export const POLL_IDLE_MS = 10_000
// Failed polls back off from POLL_IDLE_MS, doubling up to this.
export const POLL_MAX_BACKOFF_MS = 60_000
// While playing, poll this long after the track should end, so the next
// track shows promptly instead of up to POLL_PLAYING_MS later.
export const TRACK_END_SLACK_MS = 750
// A progress further than this from where the clock says it should be is a
// seek (here or on another device), so it's news.
const PROGRESS_DRIFT_MS = 2_000
// After a seek here, state replies keep the chosen spot this long unless
// Spotify agrees with it (#423): Spotify applies a seek a moment after it
// answers, and a reply requested before a newer seek carries the old spot.
export const SEEK_HOLD_MS = 3_000

// Where the snapshot's track should be now, by the clock.
function expectedProgress(snapshot, now) {
  const progress = snapshot?.track?.progress_ms
  if (progress == null) return null
  if (!snapshot.is_playing || !snapshot.progress_at) return progress
  return progress + (now - snapshot.progress_at)
}

/**
 * Is the polled data news? Progress that moved with the clock is not: the
 * progress bars advance it themselves (useLiveProgress), so a poll during
 * playback doesn't re-render the app every few seconds.
 */
function pollIsNews(data, last, now) {
  if (!last) return true
  const { track: trackA, ...restA } = data
  const { track: trackB, progress_at: _at, ...restB } = last
  if (JSON.stringify(restA) !== JSON.stringify(restB)) return true
  if (!trackA || !trackB) return trackA !== trackB
  const { progress_ms: pa, ...tA } = trackA
  const { progress_ms: _pb, ...tB } = trackB
  if (JSON.stringify(tA) !== JSON.stringify(tB)) return true
  const expected = expectedProgress(last, now)
  return pa != null && expected != null && Math.abs(pa - expected) > PROGRESS_DRIFT_MS
}

function nextPollDelay(snapshot, failures, now) {
  if (failures > 0) return Math.min(POLL_IDLE_MS * 2 ** (failures - 1), POLL_MAX_BACKOFF_MS)
  if (!snapshot?.is_playing || !snapshot.track) return POLL_IDLE_MS
  const progress = expectedProgress(snapshot, now)
  const duration = snapshot.track.duration_ms
  if (progress == null || !duration) return POLL_PLAYING_MS
  const untilEnd = Math.max(0, duration - progress) + TRACK_END_SLACK_MS
  return Math.min(POLL_PLAYING_MS, untilEnd)
}

// A request that never throws: network failures and timeouts come back as null.
async function request(path, options, session) {
  try {
    return await apiFetch(path, options, session)
  } catch {
    return null
  }
}

const GUESS_HOLD_MS = 4_000

function sameTrack(track, guess) {
  if (!track) return false
  if (guess.service_id && track.service_id) return track.service_id === guess.service_id
  return !!guess.name && track.name === guess.name
}

// After the direct path hands a poll to the backend (no usable token), stay
// on the backend this long before trying Spotify directly again.
export const DIRECT_RETRY_MS = 5 * 60_000

/**
 * options.direct: poll Spotify from the browser instead of GET
 * /playback/state (#533). Player commands always go through the backend.
 */
export function usePlayback(session = null, { direct = false } = {}) {
  const [state, setState] = useState({ is_playing: false, track: null, device: null })
  // The last snapshot from Spotify, stamped with when it was taken.
  const lastPollDataRef = useRef(null)
  const stateRef = useRef(state)
  useLayoutEffect(() => { stateRef.current = state })
  const sessionRef = useRef(session)
  useLayoutEffect(() => { sessionRef.current = session })
  const hasSession = !!session
  // Restarts the poll timer from now, for the latest state. Set while polling.
  const reschedulePollRef = useRef(null)

  // The track a skip guessed (#344), held over snapshots that still show an
  // earlier track until Spotify reports it or GUESS_HOLD_MS passes, so quick
  // skips in a row don't flip the title back and forth (#413).
  const heldGuessRef = useRef(null) // { guess, until }
  const skipSeqRef = useRef(0)

  // The last seek made here: { positionMs, at, trackName }.
  const seekRef = useRef(null)

  // Keeps a fresh seek's spot over a state reply that hasn't caught up (#423).
  const holdSeek = useCallback((data, requestedAt) => {
    const held = seekRef.current
    const progress = data?.track?.progress_ms
    if (!held || progress == null) return data
    const now = Date.now()
    const stale = requestedAt < held.at
    if (data.track.name !== held.trackName || (!stale && now - held.at >= SEEK_HOLD_MS)) {
      seekRef.current = null
      return data
    }
    const expected = held.positionMs + (data.is_playing ? now - held.at : 0)
    if (Math.abs(progress - expected) <= PROGRESS_DRIFT_MS) {
      if (!stale) seekRef.current = null
      return data
    }
    return { ...data, track: { ...data.track, progress_ms: expected } }
  }, [])

  // `seekChecked`: holdSeek already ran on this reply (the poll checks news first).
  const applySnapshot = useCallback((rawData, requestedAt = Date.now(), seekChecked = false) => {
    const data = seekChecked ? rawData : holdSeek(rawData, requestedAt)
    const snapshot = { ...data, progress_at: Date.now() }
    lastPollDataRef.current = snapshot
    const held = heldGuessRef.current
    if (held && (Date.now() >= held.until || sameTrack(snapshot.track, held.guess))) {
      heldGuessRef.current = null
    }
    if (heldGuessRef.current) {
      setState(prev => ({ ...prev, ...snapshot, track: prev.track, progress_at: prev.progress_at }))
    } else {
      setState(prev => ({ ...prev, ...snapshot }))
    }
    reschedulePollRef.current?.()
  }, [holdSeek])

  const directRef = useRef(direct)
  useLayoutEffect(() => { directRef.current = direct })
  const directOffUntilRef = useRef(0)

  // The playback state: { ok: true, data } or { ok: false }. Straight from
  // Spotify when `direct`, else (or when that can't) from the backend.
  const readState = useCallback(async (background = true) => {
    if (directRef.current && Date.now() >= directOffUntilRef.current) {
      const result = await fetchPlaybackDirect(sessionRef.current)
      if (result?.data) return { ok: true, data: result.data }
      if (result?.failed) return { ok: false }
      directOffUntilRef.current = Date.now() + DIRECT_RETRY_MS
    }
    try {
      const res = await apiFetch('/playback/state', { background }, sessionRef.current)
      if (!res?.ok) return { ok: false }
      return { ok: true, data: await res.json() }
    } catch {
      return { ok: false }
    }
  }, [])

  // Reconciliation fetch after a control: Spotify needs a moment to apply it.
  const refreshSoon = useCallback((delayMs = 500) => {
    setTimeout(async () => {
      const requestedAt = Date.now()
      const result = await readState()
      if (result.ok) applySnapshot(result.data, requestedAt)
    }, delayMs)
  }, [applySnapshot, readState])

  useEffect(() => {
    if (!hasSession) return

    let mounted = true
    let timer = null
    let failures = 0
    let inFlight = false

    function schedule(delayMs) {
      clearTimeout(timer)
      timer = setTimeout(poll, delayMs)
    }

    function scheduleNext() {
      if (!mounted) return
      const now = Date.now()
      // Spotify quota/rate limit: no polls until the backoff ends rather than
      // adding to the request count (#232).
      const limitedFor = spotifyRateLimitedUntil() - now
      schedule(limitedFor > 0
        ? limitedFor
        : nextPollDelay(lastPollDataRef.current ?? stateRef.current, failures, now))
    }

    async function poll() {
      if (!mounted) return
      // Nobody is looking (background tab, phone locked): don't spend
      // requests or Spotify quota. A poll runs as soon as it is shown (#232).
      if (document.visibilityState === 'hidden' || spotifyRateLimitedUntil() > Date.now() || inFlight) {
        scheduleNext()
        return
      }
      inFlight = true
      try {
        const requestedAt = Date.now()
        const result = await readState()
        if (!mounted) return
        if (result.ok) {
          failures = 0
          const data = holdSeek(result.data, requestedAt)
          if (pollIsNews(data, lastPollDataRef.current, Date.now())) applySnapshot(data, requestedAt, true)
        } else {
          failures++
        }
      } catch {
        failures++
      } finally {
        inFlight = false
      }
      scheduleNext()
    }

    reschedulePollRef.current = scheduleNext
    poll()
    function pollNowIfShown() {
      if (document.visibilityState === 'visible') poll()
    }
    document.addEventListener('visibilitychange', pollNowIfShown)
    window.addEventListener('focus', pollNowIfShown)
    return () => {
      mounted = false
      clearTimeout(timer)
      reschedulePollRef.current = null
      document.removeEventListener('visibilitychange', pollNowIfShown)
      window.removeEventListener('focus', pollNowIfShown)
    }
  }, [hasSession, applySnapshot, holdSeek, readState])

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

  // Skips take a guess at the new track (lib/skipGuess.js) and show it at
  // once, so the title changes with the cover's spin (#344); a failed skip
  // puts the old track back, the next poll settles the rest.
  // Only the latest skip may put the track back if it fails, so an earlier
  // skip failing never undoes a later one (#413).
  const skip = useCallback(async (path, guess) => {
    const before = stateRef.current
    const seq = ++skipSeqRef.current
    if (guess && before.track) {
      setState(prev => (prev.track
        ? { ...prev, track: { ...prev.track, ...guess }, progress_at: Date.now() }
        : prev))
      heldGuessRef.current = (guess.service_id || guess.name)
        ? { guess, until: Date.now() + GUESS_HOLD_MS }
        : null
    }
    const err = await control(path, { method: 'POST' })
    if (err && guess && before.track && seq === skipSeqRef.current) {
      heldGuessRef.current = null
      setState(prev => ({ ...prev, track: before.track, progress_at: before.progress_at }))
    }
    return err
  }, [control])

  const previousTrack = useCallback(
    (guess) => skip('/playback/previous', guess),
    [skip],
  )

  const nextTrack = useCallback(
    (guess) => skip('/playback/next', guess),
    [skip],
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
    const result = await readState(false)
    if (result.ok) applySnapshot(result.data)
    return null
  }, [applySnapshot, readState])

  // Seeks show the new spot at once (#417), so the knob doesn't jump back to
  // the old one while Spotify answers; a failed seek puts the old one back.
  const seek = useCallback(async (positionMs) => {
    const before = stateRef.current
    const mine = before.track ? { positionMs, at: Date.now(), trackName: before.track.name } : null
    if (mine) {
      seekRef.current = mine
      setState(prev => (prev.track
        ? { ...prev, track: { ...prev.track, progress_ms: positionMs }, progress_at: Date.now() }
        : prev))
    }
    const err = await control('/playback/seek', {
      method: 'PUT',
      body: JSON.stringify({ position_ms: positionMs }),
    })
    if (err && before.track) {
      if (seekRef.current === mine) seekRef.current = null
      setState(prev => ({ ...prev, track: before.track, progress_at: before.progress_at }))
    }
    return err
  }, [control])

  return { state, play, playTrack, pause, previousTrack, nextTrack, setVolume, fetchDevices, fetchQueue, seek, transferPlayback }
}
