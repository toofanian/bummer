// Albums saved in Bummer from the catalogue (#397). They live in their own
// table (user_albums), not in the synced Spotify library, so a library sync
// never drops them; the app shows the two together (mergeSaved).
//
// Save and remove show at once and roll back if the server refuses, with a
// notice (the person asked for it, so a failure is worth saying).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export const SAVED_ALBUMS_KEY = 'bsi_saved_albums'

function readStored() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_ALBUMS_KEY))
    return Array.isArray(list) ? list : []
  } catch { return [] }
}

const flatten = album => ({
  ...album,
  artists: (album.artists || []).map(a => (typeof a === 'string' ? a : a.name)),
})

// The synced library plus the saved albums it doesn't already have.
export function mergeSaved(synced, saved) {
  if (!saved?.length) return synced
  const have = new Set(synced.map(a => a.service_id))
  const extra = saved.filter(a => !have.has(a.service_id)).map(flatten)
  return extra.length ? [...synced, ...extra] : synced
}

export function useSavedAlbums({ apiFetch, notify = () => {} }) {
  const [savedAlbums, setSavedAlbums] = useState(readStored)
  const current = useRef(savedAlbums)

  useEffect(() => {
    current.current = savedAlbums
    try { localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify(savedAlbums)) } catch { /* full or blocked */ }
  }, [savedAlbums])

  const savedIds = useMemo(() => new Set(savedAlbums.map(a => a.service_id)), [savedAlbums])
  const isSaved = useCallback(key => savedIds.has(key), [savedIds])

  const saveAlbum = useCallback(async album => {
    const key = album.service_id
    setSavedAlbums(list => [{ ...album, added_at: new Date().toISOString() }, ...list.filter(a => a.service_id !== key)])
    try {
      const res = await apiFetch('/library/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album }),
      })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
      const { album: stored } = await res.json()
      setSavedAlbums(list => list.map(a => (a.service_id === key ? stored : a)))
    } catch {
      setSavedAlbums(list => list.filter(a => a.service_id !== key))
      notify(`Couldn't add ${album.name} to your library.`, { key: `save-${key}` })
    }
  }, [apiFetch, notify])

  const removeSavedAlbum = useCallback(async key => {
    const removed = current.current.find(a => a.service_id === key) ?? null
    setSavedAlbums(list => list.filter(a => a.service_id !== key))
    try {
      const res = await apiFetch(`/library/albums/${encodeURIComponent(key)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`remove failed: ${res.status}`)
    } catch {
      if (removed) {
        const album = removed
        setSavedAlbums(list => (list.some(a => a.service_id === key) ? list : [album, ...list]))
        notify(`Couldn't remove ${album.name} from your library.`, { key: `remove-${key}` })
      }
    }
  }, [apiFetch, notify])

  return { savedAlbums, setSavedAlbums, isSaved, saveAlbum, removeSavedAlbum }
}
