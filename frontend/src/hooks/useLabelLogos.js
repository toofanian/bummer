import { useEffect, useMemo, useRef, useState } from 'react'
import { groupByLabel } from '../lib/labels'

/** Real label groups as [{ key, name }], most albums first (looked up first). */
export function labelRefs(albums, aliases) {
  return groupByLabel(albums, aliases)
    .filter(g => g.kind === 'label')
    .sort((a, b) => b.albums.length - a.albums.length || a.name.localeCompare(b.name))
    .map(g => ({ key: g.key, name: g.name }))
}

/**
 * Label key -> logo ({ url, dark }) or null (#277). Once enabled, asks the
 * backend (`fetchLogos(labels)` -> { label_logos, pending }) for every label
 * it has no answer for. The backend looks labels up a few per second, so
 * while some are pending and the last round found anything, it asks again.
 */
export function useLabelLogos({ enabled, albums, aliases, fetchLogos, retryMs = 1000 }) {
  const [logos, setLogos] = useState({})
  // Keys already answered; only touched inside the effect.
  const known = useRef(new Set())
  const refs = useMemo(() => (enabled ? labelRefs(albums, aliases) : []), [enabled, albums, aliases])

  useEffect(() => {
    if (refs.length === 0) return undefined
    let cancelled = false
    let timer = null
    const round = () => {
      const missing = refs.filter(r => !known.current.has(r.key))
      if (missing.length === 0) return
      Promise.resolve(fetchLogos(missing))
        .then(data => {
          if (cancelled) return
          const found = data?.label_logos ?? {}
          const keys = Object.keys(found)
          if (keys.length === 0) return
          for (const k of keys) known.current.add(k)
          setLogos(prev => ({ ...prev, ...found }))
          if (data?.pending > 0) timer = setTimeout(round, retryMs)
        })
        .catch(() => {})
    }
    round()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [refs, fetchLogos, retryMs])

  return logos
}
