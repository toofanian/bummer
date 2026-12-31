import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../notices'
import { rotationMapFromMetadata } from '../lib/rotation'

function withLevel(map, albumId, level) {
  const next = { ...map }
  if (level) next[albumId] = level
  else delete next[albumId]
  return next
}

/**
 * Album rotation levels (#312): { service_id: 'core'|'high'|'low'|'situational' }.
 * Loads them once enabled (`fetchAll()` -> GET /metadata/all), and tries
 * again the next time it is enabled if that failed. `setRotation(id, level|null)`
 * shows the change at once and saves it with `save(id, level)`, putting the
 * old level back if the save fails.
 */
export function useRotation({ enabled, fetchAll, save }) {
  const [rotationMap, setRotationMap] = useState({})
  const loaded = useRef(false)
  // Levels being saved: a load that lands meanwhile must not undo them.
  const saving = useRef(new Map())
  const mapRef = useRef(rotationMap)
  useEffect(() => { mapRef.current = rotationMap }, [rotationMap])

  useEffect(() => {
    if (!enabled || loaded.current) return undefined
    loaded.current = true
    let cancelled = false
    Promise.resolve()
      .then(() => fetchAll())
      .then(data => {
        if (cancelled) return
        let next = rotationMapFromMetadata(data)
        for (const [id, level] of saving.current) next = withLevel(next, id, level)
        setRotationMap(next)
      })
      .catch(() => { loaded.current = false })
    return () => { cancelled = true }
  }, [enabled, fetchAll])

  const setRotation = useCallback(async (albumId, level) => {
    const before = mapRef.current[albumId] ?? null
    setRotationMap(prev => withLevel(prev, albumId, level))
    saving.current.set(albumId, level)
    try {
      await save(albumId, level)
    } catch {
      setRotationMap(prev => withLevel(prev, albumId, before))
      notify("Couldn't save the rotation. Try again.", { key: 'rotation-save' })
    } finally {
      if (saving.current.get(albumId) === level) saving.current.delete(albumId)
    }
  }, [save])

  // An album now under another id (#397: a saved album joined to its synced
  // copy): its level goes with it, unless the new id already has one. The
  // server has moved it already.
  const moveRotation = useCallback((fromId, toId) => {
    setRotationMap(prev => {
      if (!(fromId in prev)) return prev
      const next = { ...prev }
      if (!next[toId]) next[toId] = next[fromId]
      delete next[fromId]
      return next
    })
  }, [])

  return { rotationMap, setRotation, moveRotation }
}
