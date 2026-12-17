import { useEffect, useState } from 'react'

const TICK_MS = 1_000

function progressAt({ progressMs, durationMs, playing, at }, now) {
  const base = progressMs ?? 0
  const live = playing && at ? base + Math.max(0, now - at) : base
  return durationMs > 0 ? Math.min(live, durationMs) : live
}

/**
 * The track's position now: the last playback snapshot (progress at time
 * `at`) moved on by the clock while playing (#317). Playback is polled every
 * few seconds; this keeps the progress bar moving smoothly in between, and
 * only the bar re-renders each second, not the app.
 */
export function useLiveProgress({ progressMs, durationMs, playing, at }) {
  const [now, setNow] = useState(() => Date.now())
  const ticking = !!(playing && at)

  useEffect(() => {
    if (!ticking) return
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [ticking])

  // A snapshot newer than the last tick counts from its own time.
  return progressAt({ progressMs, durationMs, playing, at }, Math.max(now, at ?? 0))
}
