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
 */
export function useLabelLogos({ enabled, albums, aliases, fetchLogos, retryMs = 1000, backoffMs = BACKOFF_MS }) {
  const [logos, setLogos] = useState({})
  // Keys already answered; only touched inside the effect.
  const known = useRef(new Set())
  const refs = useMemo(() => (enabled ? labelRefs(albums, aliases) : []), [enabled, albums, aliases])

  useEffect(() => {
    if (refs.length === 0) return undefined
    let cancelled = false
    let timer = null
    let misses = 0
    const later = ms => { if (!cancelled) timer = setTimeout(round, ms) }
    const stalled = () => {
      if (misses < backoffMs.length) later(backoffMs[misses])
      misses += 1
    }
    function round() {
      const missing = refs.filter(r => !known.current.has(r.key))
      if (missing.length === 0) return
      Promise.resolve()
        .then(() => fetchLogos(missing))
        .then(data => {
          if (cancelled) return
          const found = data?.label_logos ?? {}
          const keys = Object.keys(found)
          if (keys.length === 0) {
            if (data?.pending > 0) stalled()
            return
          }
          misses = 0
          for (const k of keys) known.current.add(k)
          setLogos(prev => ({ ...prev, ...found }))
          if (data?.pending > 0) later(retryMs)
        })
        .catch(() => { if (!cancelled) stalled() })
    }
    round()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [refs, fetchLogos, retryMs, backoffMs])

  return logos
}
