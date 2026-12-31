// Albums saved in Bummer from the catalogue (#397). They live in their own
// table (user_albums), not in the synced Spotify library, so a library sync
// never drops them; the app shows the two together (mergeSaved).
//
// With Spotify connected, the server saves an album Spotify has in Spotify
// too and answers with the Spotify album: it joins the synced library
// (setSynced) as one copy, and only an album Spotify lacks stays here.
// Removing a synced album removes it from Spotify (removeAlbum).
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

export function useSavedAlbums({ apiFetch, notify = () => {}, synced = [], setSynced = () => {}, onMoved = () => {} }) {
  const [savedAlbums, setSavedAlbums] = useState(readStored)
  const current = useRef(savedAlbums)
  const syncedRef = useRef(synced)
  useEffect(() => { syncedRef.current = synced }, [synced])

  useEffect(() => {
    current.current = savedAlbums
    try { localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify(savedAlbums)) } catch { /* full or blocked */ }
  }, [savedAlbums])

  const savedIds = useMemo(() => new Set(savedAlbums.map(a => a.service_id)), [savedAlbums])
  const isSaved = useCallback(key => savedIds.has(key), [savedIds])

  // hints: { spotifyId, barcode } from MusicBrainz, to find it in Spotify.
  // Resolves to the id it's kept under (the Spotify album's, after a save in
  // Spotify), or null if it failed.
  const saveAlbum = useCallback(async (album, { spotifyId, barcode } = {}) => {
    const key = album.service_id
    setSavedAlbums(list => [{ ...album, added_at: new Date().toISOString() }, ...list.filter(a => a.service_id !== key)])
    try {
      const res = await apiFetch('/library/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album, ...(spotifyId && { spotify_id: spotifyId }), ...(barcode && { barcode }) }),
      })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
      const { album: stored, source } = await res.json()
      if (source === 'spotify') {
        setSavedAlbums(list => list.filter(a => a.service_id !== key))
        const one = flatten(stored)
        setSynced(list => (list.some(a => a.service_id === one.service_id) ? list : [one, ...list]))
        return one.service_id
      }
      setSavedAlbums(list => list.map(a => (a.service_id === key ? stored : a)))
      return key
    } catch {
      setSavedAlbums(list => list.filter(a => a.service_id !== key))
      notify(`Couldn't add ${album.name} to your library.`, { key: `save-${key}` })
      return null
    }
  }, [apiFetch, notify, setSynced])

  // A catalogue album leaves Bummer; a synced one leaves Spotify too.
  const removeAlbum = useCallback(async key => {
    const savedIndex = current.current.findIndex(a => a.service_id === key)
    const syncedIndex = savedIndex < 0 ? syncedRef.current.findIndex(a => a.service_id === key) : -1
    const removed = savedIndex >= 0 ? current.current[savedIndex] : syncedRef.current[syncedIndex] ?? null
    if (savedIndex >= 0) setSavedAlbums(list => list.filter(a => a.service_id !== key))
    if (syncedIndex >= 0) setSynced(list => list.filter(a => a.service_id !== key))
    try {
      const res = await apiFetch(`/library/albums/${encodeURIComponent(key)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`remove failed: ${res.status}`)
    } catch {
      if (!removed) return
      const album = removed
      if (savedIndex >= 0) setSavedAlbums(list => (list.some(a => a.service_id === key) ? list : [album, ...list]))
      if (syncedIndex >= 0) {
        setSynced(list => (list.some(a => a.service_id === key)
          ? list
          : [...list.slice(0, syncedIndex), album, ...list.slice(syncedIndex)]))
      }
      notify(`Couldn't remove ${album.name} from your library.`, { key: `remove-${key}` })
    }
  }, [apiFetch, notify, setSynced])

  // An album found on Spotify (Library search, #397): saved in Spotify and
  // added to the synced library, shown at once.
  const saveSpotifyAlbum = useCallback(async album => {
    const id = album.service_id
    const shown = flatten({ ...album, added_at: new Date().toISOString() })
    setSynced(list => (list.some(a => a.service_id === id) ? list : [shown, ...list]))
    try {
      const res = await apiFetch(`/library/spotify-albums/${encodeURIComponent(id)}`, { method: 'POST' })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
      const { album: stored } = await res.json()
      const one = flatten(stored)
      setSynced(list => list.map(a => (a.service_id === id ? one : a)))
      return one.service_id
    } catch {
      setSynced(list => list.filter(a => a !== shown))
      notify(`Couldn't add ${album.name} to your library.`, { key: `save-${id}` })
      return null
    }
  }, [apiFetch, notify, setSynced])


  // After connecting Spotify, when the person says yes (#397): each saved
  // album Spotify has is saved there and moves into the synced library; the
  // rest stay here. Resolves to { added, kept }, or null if it failed (what
  // was added by then stays added).
  const addSavedToSpotify = useCallback(async () => {
    let after = null
    let added = 0
    let kept = 0
    try {
      do {
        const res = await apiFetch('/library/albums/to-spotify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(after ? { after } : {}),
        })
        if (!res.ok) throw new Error(`to-spotify failed: ${res.status}`)
        const page = await res.json()
        const moved = page.added ?? []
        if (moved.length) {
          const keys = new Set(moved.map(m => m.key))
          for (const m of moved) onMoved(m.key, m.album.service_id)
          setSavedAlbums(list => list.filter(a => !keys.has(a.service_id)))
          const albums = moved.map(m => flatten(m.album))
          setSynced(list => {
            const have = new Set(list.map(a => a.service_id))
            const fresh = albums.filter(a => !have.has(a.service_id))
            return fresh.length ? [...fresh, ...list] : list
          })
        }
        added += moved.length
        kept += page.kept ?? 0
        after = page.next ?? null
      } while (after)
      return { added, kept }
    } catch {
      return null
    }
  }, [apiFetch, setSynced, onMoved])

  return { savedAlbums, setSavedAlbums, isSaved, saveAlbum, saveSpotifyAlbum, removeAlbum, addSavedToSpotify }
}
