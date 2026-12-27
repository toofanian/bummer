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
 *
 * `refresh` lists seeded labels due a new lookup (old misses): they are asked
 * for too, but keep showing their seeded answer, so a label never changes its
 * picture on screen; the backend saves what it finds for the next open (#444).
 * Seeded logo images are fetched in the background after `warmDelayMs`, so
 * they are in the browser's cache before the Labels tab opens.
 */
export function useLabelLogos({ enabled, albums, aliases, seed, refresh, fetchLogos, retryMs = 1000, backoffMs = BACKOFF_MS, warmDelayMs = 1500 }) {
  const [found, setFound] = useState({})
  useWarmImages(seed, warmDelayMs)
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
    const seeded = key => seed != null && key in seed
    const due = new Set(refresh ?? [])
    const toAsk = key => !known.current.has(key) && (!seeded(key) || due.has(key))
    const giveUp = () => {
      const left = refs.filter(r => toAsk(r.key))
      if (cancelled || left.length === 0) return
      // Not asked for again this session; the next open tries them again.
      for (const r of left) known.current.add(r.key)
      const blank = left.filter(r => !seeded(r.key))
      if (blank.length > 0) setFound(prev => ({ ...Object.fromEntries(blank.map(r => [r.key, null])), ...prev }))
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
        const missing = refs.filter(r => toAsk(r.key))
        if (missing.length === 0) return
        const lookup = Promise.resolve()
          .then(() => fetchLogos(missing))
          .then(data => {
            // Kept even if this run was replaced: the answer is still good.
            const answers = data?.label_logos ?? {}
            for (const k of Object.keys(answers)) known.current.add(k)
            // A seeded label keeps what it shows until the next open.
            const shown = Object.fromEntries(Object.entries(answers).filter(([k]) => !seeded(k)))
            if (Object.keys(shown).length > 0) setFound(prev => ({ ...prev, ...shown }))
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
  }, [refs, seed, refresh, fetchLogos, retryMs, backoffMs])

  return useMemo(() => ({ ...seed, ...found }), [seed, found])
}

// Logo URLs already fetched this session.
const warmed = new Set()

/** Fetches the logos in `seed` in the background, once each, after `delayMs`. */
function useWarmImages(seed, delayMs) {
  useEffect(() => {
    if (!seed || typeof Image === 'undefined') return undefined
    const urls = Object.values(seed).map(l => l?.url).filter(u => u && !warmed.has(u))
    if (urls.length === 0) return undefined
    const timer = setTimeout(() => {
      for (const url of urls) {
        if (warmed.has(url)) continue
        warmed.add(url)
        const img = new Image()
        img.decoding = 'async'
        img.referrerPolicy = 'no-referrer'
        img.src = url
      }
    }, delayMs)
    return () => clearTimeout(timer)
  }, [seed, delayMs])
}
