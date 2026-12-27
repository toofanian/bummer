import { useEffect, useMemo, useRef, useState } from 'react'
import { groupByLabel } from '../lib/labels'

/** Real label groups as [{ key, name }], most albums first (looked up first). */
export function labelRefs(albums, aliases) {
  return groupByLabel(albums, aliases)
    .filter(g => g.kind === 'label')
    .sort((a, b) => b.albums.length - a.albums.length || a.name.localeCompare(b.name))
    .map(g => ({ key: g.key, name: g.name }))
}

// Waits after a round that failed or found nothing, before giving up.
const BACKOFF_MS = [5000, 15000, 60000]

/**
 * Label key -> logo ({ url, dark }) or null (#277). Once enabled, asks the
 * backend (`fetchLogos(labels)` -> { label_logos, pending }) for every label
 * it has no answer for. The backend looks labels up a batch at a time, so
 * while some are pending it asks again: soon after a round that found
 * something, and with growing waits (`backoffMs`) after one that failed or
 * found nothing, giving up once those run out (#294).
 *
 * `seed` holds answers already known (the cached ones GET /startup sends), so
 * they show at once and are never asked for. A label with no answer yet is
 * missing from the result (callers show a blank tile, not a cover that a logo
 * then replaces); once the hook gives up, the labels left answer null.
 */
export function useLabelLogos({ enabled, albums, aliases, seed, fetchLogos, retryMs = 1000, backoffMs = BACKOFF_MS }) {
  const [found, setFound] = useState({})
  // Keys already answered; only touched inside the effect.
  const known = useRef(new Set())
  // The lookup in flight, if any (a promise that never rejects).
  const inFlight = useRef(null)
  const refs = useMemo(() => (enabled ? labelRefs(albums, aliases) : []), [enabled, albums, aliases])

  useEffect(() => {
    if (refs.length === 0) return undefined
    let cancelled = false
    let timer = null
    let misses = 0
    const later = ms => { if (!cancelled) timer = setTimeout(round, ms) }
    const answered = key => known.current.has(key) || (seed != null && key in seed)
    const giveUp = () => {
      const left = refs.filter(r => !answered(r.key))
      if (cancelled || left.length === 0) return
      // Not asked for again this session; the next open tries them again.
      for (const r of left) known.current.add(r.key)
      setFound(prev => ({ ...Object.fromEntries(left.map(r => [r.key, null])), ...prev }))
    }
    const stalled = () => {
      if (misses < backoffMs.length) later(backoffMs[misses])
      else giveUp()
      misses += 1
    }
    function round() {
      // Wait for a lookup still out from an earlier run (the library changed
      // mid-lookup), so its labels are not asked for twice (#316).
      Promise.resolve(inFlight.current).then(() => {
        if (cancelled) return
        const missing = refs.filter(r => !answered(r.key))
        if (missing.length === 0) return
        const lookup = Promise.resolve()
          .then(() => fetchLogos(missing))
          .then(data => {
            // Kept even if this run was replaced: the answer is still good.
            const answers = data?.label_logos ?? {}
            for (const k of Object.keys(answers)) known.current.add(k)
            if (Object.keys(answers).length > 0) setFound(prev => ({ ...prev, ...answers }))
            return data
          })
        inFlight.current = lookup.catch(() => {})
        lookup
          .then(data => {
            if (cancelled) return
            if (Object.keys(data?.label_logos ?? {}).length === 0) {
              if (data?.pending > 0) stalled()
              return
            }
            misses = 0
            if (data?.pending > 0) later(retryMs)
          })
          .catch(() => { if (!cancelled) stalled() })
      })
    }
    round()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [refs, seed, fetchLogos, retryMs, backoffMs])

  return useMemo(() => ({ ...seed, ...found }), [seed, found])
}
