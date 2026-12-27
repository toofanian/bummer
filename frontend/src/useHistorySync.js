import { useEffect, useRef } from 'react'
import { apiFetch } from './api'

// Album plays come from Spotify's recently played list (#419): the backend
// reads it and logs every album listened to three tracks in a row, wherever
// and whenever it was played. The app asks it to look when it opens, when it
// is shown again, and when the playing track changes (a track just ended),
// at most once per SYNC_MIN_INTERVAL_MS.
export const SYNC_MIN_INTERVAL_MS = 30_000

export function useHistorySync({ session, trackId, onLogged }) {
  const sessionRef = useRef(session)
  const onLoggedRef = useRef(onLogged)
  const lastRef = useRef(-Infinity)
  const syncRef = useRef(null)
  useEffect(() => {
    sessionRef.current = session
    onLoggedRef.current = onLogged
  })
  const hasSession = !!session

  useEffect(() => {
    if (!hasSession) return
    let mounted = true
    syncRef.current = async () => {
      const now = Date.now()
      if (now - lastRef.current < SYNC_MIN_INTERVAL_MS) return
      lastRef.current = now
      try {
        const res = await apiFetch('/home/history/sync', { method: 'POST', background: true }, sessionRef.current)
        if (!mounted || !res?.ok) return
        const data = await res.json()
        if (mounted && data?.logged > 0) onLoggedRef.current?.()
      } catch { /* background work stays quiet; the next look catches up */ }
    }
    syncRef.current()
    const onShown = () => { if (document.visibilityState !== 'hidden') syncRef.current?.() }
    document.addEventListener('visibilitychange', onShown)
    return () => {
      mounted = false
      syncRef.current = null
      document.removeEventListener('visibilitychange', onShown)
    }
  }, [hasSession])

  const firstTrack = useRef(true)
  useEffect(() => {
    if (firstTrack.current) { firstTrack.current = false; return }
    if (trackId) syncRef.current?.()
  }, [trackId])
}
