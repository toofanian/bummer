import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Normalize artist entries to plain strings. Backend may send either
// "Artist Name" or {"name": "Artist Name", "id": "..."} depending on
// cache state. This ensures the frontend always sees strings.
// The album page's Back link is named after the screen it returns to.
const VIEW_LABELS = { home: 'Home', library: 'Library', collections: 'Collections', digest: 'Digest' }
function albumBackLabel(view) {
  if (typeof view === 'string') return VIEW_LABELS[view] || 'Back'
  return view?.name || 'Back'
}

function flattenArtists(albums) {
  return albums.map(a => ({
    ...a,
    artists: (a.artists || []).map(art => typeof art === 'string' ? art : art.name),
  }))
}

import CollectionDetailHeader from './components/CollectionDetailHeader'
import PlaybackBar from './components/PlaybackBar'
import { filterAlbums } from './filterAlbums'
import { syncLibrary } from './librarySync'
import { cachedTracks } from './trackCache'
import {
  AlbumTable,
  ArtistsView,
  LabelsView,
  CollectionsPane,
  TagManagerPage,
  DigestView,
  SettingsPage,
  OnboardingWizard,
  SignupScreen,
  SearchOverlay,
  CollectionPicker,
  FullScreenNowPlaying,
  NowPlayingPane,
  prefetchViews,
} from './lazyViews'
import { usePlayback } from './usePlayback'
import DevicePicker from './components/DevicePicker'
import HomePage from './components/HomePage'
import BottomTabBar from './components/BottomTabBar'
import MiniPlaybackBar from './components/MiniPlaybackBar'
import AlbumPage from './components/AlbumPage'
import { groupByLabel } from './lib/labels'
import LibraryViewToggle from './components/LibraryViewToggle'
import { useIsMobile } from './hooks/useIsMobile'
import { useAuth } from './hooks/useAuth'
import { useSpotifyAuth } from './hooks/useSpotifyAuth'
import { useCollectionMembership } from './hooks/useCollectionMembership'
import BulkAddBar from './components/BulkAddBar'
import TabBar from './components/TabBar'
import { apiFetch, SPOTIFY_REAUTH_EVENT, SPOTIFY_RATE_LIMITED_EVENT } from './api'
import supabase from './supabaseClient'
import { useCollectionsViewMode } from './hooks/useCollectionsViewMode'
const CACHE_KEY = 'bsi_albums_cache'

function coversFromIndex(index) {
  const out = {}
  Object.entries(index).forEach(([colId, entry]) => { out[colId] = entry.covers ?? [] })
  return out
}

export default function App() {
  const [view, setView] = useState('home') // 'home' | 'library' | 'collections' | collection object
  const [albums, setAlbums] = useState([])
  const [collections, setCollections] = useState([])
  const [collectionAlbums, setCollectionAlbums] = useState([])
  // Tag tree for the collections sidebar (Task 12 wire-up).
  const [tags, setTags] = useState([])
  // Currently-selected tag id in the sidebar (null = "All").
  const [selectedTagId, setSelectedTagId] = useState(null)
  // Mosaic cache: { [collectionId]: [{ service_id, name, image_url }] } —
  // first covers per collection, kept at app level across tab switches.
  const [collectionCovers, setCollectionCovers] = useState({})
  // Set when albumCollectionMap is replaced by a fresh index (initial load),
  // so the membership-change effect below doesn't refetch what we just got.
  const skipCoverRefresh = useRef(false)
  const coversLoaded = useRef(false)
  // Map of collectionId -> tagId[] used to filter the collections grid by tag.
  // KNOWN SHORTCUT: populated via direct supabase query rather than a backend
  // endpoint (see comment in loadData) to avoid an N+1 fetch and a new route.
  const [collectionTagsMap, setCollectionTagsMap] = useState({})
  const [viewMode, setViewMode] = useCollectionsViewMode()
  const [listenCounts, setListenCounts] = useState({})
  const [labelAliases, setLabelAliases] = useState({})
  // albumCollectionMap: { [service_id]: string[] } — IDs of collections the album belongs to
  const {
    albumCollectionMap,
    setAlbumCollectionMap,
    addAlbumsToCollection,
    removeAlbumFromCollection,
    deleteCollection: removeCollectionFromMap,
  } = useCollectionMembership({})
  const [albumsLoading, setAlbumsLoading] = useState(true)
  const [collectionsLoading, setCollectionsLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [librarySubView, setLibrarySubViewRaw] = useState(() => {
    try {
      const stored = localStorage.getItem('library_view')
      const val = stored === 'artists' || stored === 'labels' ? stored : 'albums'
      localStorage.setItem('library_view', val)
      return val
    } catch { return 'albums' }
  }) // 'albums' | 'artists' | 'labels'
  const setLibrarySubView = (val) => {
    try { localStorage.setItem('library_view', val) } catch {}
    setLibrarySubViewRaw(val)
  }
  // Reset library sub-view to albums when navigating away from library
  useEffect(() => {
    if (view !== 'library') {
      setLibrarySubView('albums')
    }
  }, [view])
  const [playingId, setPlayingId] = useState(null)
  const [paneOpen, setPaneOpen] = useState(false)

  const [playbackMessage, setPlaybackMessage] = useState(null)
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false)
  const { session, loading: authLoading, logout } = useAuth()
  const spotifyAuth = useSpotifyAuth()

  async function handleLogout() {
    spotifyAuth.logout()
    await logout()
  }
  const sessionRef = useRef(session)
  sessionRef.current = session
  const { state: playback, play, playTrack, pause, previousTrack, nextTrack, setVolume, fetchDevices, seek, transferPlayback } = usePlayback(session)
  const [pendingPlayIntent, setPendingPlayIntent] = useState(null)
  // Shape: null | { type: 'album'|'track', contextUri?, trackUri?, albumId? }
  const [devicePickerOpen, setDevicePickerOpen] = useState(false)
  const [pickerRestrictedDevice, setPickerRestrictedDevice] = useState(false)
  const [connectingDeviceId, setConnectingDeviceId] = useState(null)
  // Picker is shown when: devicePickerOpen OR pendingPlayIntent !== null
  const isMobile = useIsMobile()
  const [selectedAlbumIds, setSelectedAlbumIds] = useState([])
  const selectedAlbumIdSet = useMemo(() => new Set(selectedAlbumIds), [selectedAlbumIds])
  const [pickerAlbumIds, setPickerAlbumIds] = useState(null)
  const [targetArtist, setTargetArtist] = useState(null)
  const [artistImages, setArtistImages] = useState({})
  // Collection playback: null | { collectionId: string, albumIds: string[], currentIndex: number }
  const [collectionPlayback, setCollectionPlayback] = useState(null)
  const collectionPlaybackRef = useRef(null)
  collectionPlaybackRef.current = collectionPlayback
  const isInCollection = view !== 'home' && view !== 'library' && view !== 'collections' && view !== 'digest' && view !== 'settings' && view !== 'tag-manager'
  const artistCount = useMemo(() => {
    const artists = new Set()
    for (const album of albums) {
      for (const artist of (album.artists ?? [])) {
        artists.add(artist)
      }
    }
    return artists.size
  }, [albums])
  const labelCount = useMemo(() => groupByLabel(albums, labelAliases).length, [albums, labelAliases])
  const nowPlayingAlbum = useMemo(() => {
    const trackAlbumServiceId = playback.track?.album_service_id
    if (trackAlbumServiceId) {
      return albums.find(a => a.service_id === trackAlbumServiceId)
    }
    // Fallback (older backend responses without album_service_id)
    return albums.find(a => a.name === playback.track?.album)
  }, [albums, playback.track?.album_service_id, playback.track?.album])
  const nowPlayingServiceId = nowPlayingAlbum?.service_id ?? playback.track?.album_service_id ?? null
  const nowPlayingImageUrl = nowPlayingAlbum?.image_url ?? playback.track?.image_url ?? null
  // Album for the album page from the now-playing views: the library copy,
  // or a minimal album built from the playback track when it isn't saved.
  const nowPlayingDetailsAlbum = useMemo(() => {
    if (!nowPlayingServiceId) return null
    if (nowPlayingAlbum) return nowPlayingAlbum
    return {
      service_id: nowPlayingServiceId,
      name: playback.track?.album ?? '',
      artists: playback.track?.artists ?? [],
      image_url: nowPlayingImageUrl,
    }
  }, [nowPlayingServiceId, nowPlayingAlbum, playback.track?.album, playback.track?.artists, nowPlayingImageUrl])

  // Album that gets the now-playing marker (#220). Shown while playing and
  // while paused (static badge); hidden once Spotify reports no track.
  const indicatorAlbumId = (playback.is_playing || playback.track)
    ? (playingId ?? nowPlayingServiceId)
    : null

  // Restore playingId from Spotify playback state on reload
  useEffect(() => {
    if (playingId === null && nowPlayingServiceId && playback.is_playing) {
      setPlayingId(nowPlayingServiceId)
    }
  }, [nowPlayingServiceId, playback.is_playing, playingId])

  const loadData = useCallback(async () => {
    setError(null)
    // Don't clear collections/albumCollectionMap — keep existing data visible
    // during background operations. Only replace when new data arrives.

    // 1. Optimistic localStorage render
    const cached = (() => {
      try { return JSON.parse(localStorage.getItem(CACHE_KEY)) } catch { return null }
    })()
    const isColdStart = !(cached?.albums?.length)

    if (!isColdStart) {
      // Warm start: render cached albums immediately, show subtle syncing pulse
      setAlbums(flattenArtists(cached.albums))
      setAlbumsLoading(false)
      setSyncing(true)
    } else {
      // Cold start: show empty state, main UI renders immediately
      setAlbums([])
      setAlbumsLoading(true)
    }

    // Fetch tags in parallel with collections (non-fatal: a failure leaves the
    // sidebar empty rather than breaking the page).
    const tagsPromise = (async () => {
      try {
        const tagsRaw = await apiFetch('/tags', {}, sessionRef.current).then(r => r.json())
        setTags(Array.isArray(tagsRaw) ? tagsRaw : [])
      } catch {
        // swallow — sidebar will just show "No tags yet"
      }
    })()

    // Label rename/merge aliases (#210). Non-fatal: labels group without them.
    apiFetch('/labels/aliases', {}, sessionRef.current)
      .then(r => r.json())
      .then(data => {
        if (data?.aliases && typeof data.aliases === 'object') setLabelAliases(data.aliases)
      })
      .catch(() => {})

    // Fetch the full collection<->tag membership map directly via supabase.
    // KNOWN SHORTCUT: avoids adding a new backend endpoint or N+1 calls to
    // `/collections/{id}/tags`. The supabase client is already authed and RLS
    // scopes rows to the current user. Revisit if we add a server-side
    // `GET /collection-tags` endpoint.
    const collectionTagsPromise = (async () => {
      try {
        const { data, error } = await supabase
          .from('collection_tags')
          .select('collection_id, tag_id')
        if (error) return
        const map = {}
        for (const row of data || []) {
          if (!map[row.collection_id]) map[row.collection_id] = []
          map[row.collection_id].push(row.tag_id)
        }
        setCollectionTagsMap(map)
      } catch {
        // non-fatal
      }
    })()

    // Start collections fetch immediately (parallel with sync)
    const collectionsPromise = (async () => {
      try {
        const collectionsRaw = await apiFetch('/collections', {}, sessionRef.current).then(r => r.json())
        const collectionsData = Array.isArray(collectionsRaw) ? collectionsRaw : []
        setCollections(collectionsData)
        // One request for every collection's album ids + first covers. Builds
        // albumCollectionMap and the app-level mosaic cache, so the Collections
        // tab renders covers instantly on every visit (no per-collection
        // fetches). Non-fatal: on failure, mosaics show placeholders.
        const index = await fetchCollectionAlbumIndex()
        if (index) {
          const map = {}
          Object.entries(index).forEach(([colId, entry]) => {
            ;(entry.album_ids ?? []).forEach(sid => {
              if (!map[sid]) map[sid] = []
              map[sid].push(colId)
            })
          })
          coversLoaded.current = true
          skipCoverRefresh.current = true
          setAlbumCollectionMap(map)
          setCollectionCovers(coversFromIndex(index))
        }
        setCollectionsLoading(false)
      } catch {
        // Collections fetch failed — keep any existing state
        setCollectionsLoading(false)
      }
    })()

    // Fire-and-forget: listen counts don't depend on the album list.
    apiFetch('/library/listen-counts', {}, sessionRef.current)
      .then(r => r.json())
      .then(data => setListenCounts(data.counts || {}))
      .catch(() => {})

    try {
      // 2. Fetch current Supabase cache state (fast, bounded)
      const cacheResp = await apiFetch('/library/albums', {}, sessionRef.current).then(r => r.json())
      const serverAlbums = cacheResp.albums ?? []

      if (serverAlbums.length > 0) {
        setAlbums(flattenArtists(serverAlbums))
        setAlbumsLoading(false)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            albums: serverAlbums,
            total: serverAlbums.length,
            cachedAt: new Date().toISOString(),
          }))
        } catch { /* storage full or unavailable */ }
      }

      // 3. Sync with Spotify. Skipped after one request when the library is
      // unchanged since the last full sync on this device (#232).
      setSyncing(true)
      const { albums: syncedAlbums } = await syncLibrary(
        (path, options) => apiFetch(path, options, sessionRef.current),
        { userId: sessionRef.current?.user?.id ?? null, hasServerCache: serverAlbums.length > 0 },
      )
      const freshAlbums = syncedAlbums ? flattenArtists(syncedAlbums) : []
      if (freshAlbums.length > 0) {
        setAlbums(freshAlbums)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            albums: freshAlbums,
            total: freshAlbums.length,
            cachedAt: new Date().toISOString(),
          }))
        } catch { /* storage full or unavailable */ }
      }
      setSyncing(false)

      // Await collections + tags + memberships (already started in parallel)
      await Promise.all([collectionsPromise, tagsPromise, collectionTagsPromise])
    } catch (err) {
      // If we had cached data, keep it visible and swallow the error — a
      // failed background sync shouldn't wipe a warm UI. On cold start the
      // user has nothing to show, so surface the error so they can retry.
      if (isColdStart) {
        setError(err.message)
      } else {
        console.warn('Background sync failed, keeping cached library:', err)
      }
    } finally {
      setAlbumsLoading(false)
      setSyncing(false)
    }
  }, [])

  const hasSession = !!session

  // Fetch artist images when the artists view becomes active and albums are loaded
  const artistImagesFetched = useRef(false)
  useEffect(() => {
    if (librarySubView === 'artists' && albums.length > 0 && !artistImagesFetched.current) {
      artistImagesFetched.current = true
      apiFetch('/library/artist-images', {}, sessionRef.current)
        .then(r => r.json())
        .then(data => setArtistImages(data.artist_images || {}))
        .catch(() => { artistImagesFetched.current = false })
    }
  }, [librarySubView, albums.length])

  // Clear album selection when navigating away from library
  useEffect(() => {
    if (view !== 'library') {
      setSelectedAlbumIds([])
      setPickerAlbumIds(null)
    }
  }, [view])

  // Escape key clears selection
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && selectedAlbumIds.length > 0) {
        setSelectedAlbumIds([])
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedAlbumIds.length])

  async function handleCreateCollection(name) {
    // Optimistic update: add a temporary collection immediately so the UI
    // reflects the new entry without waiting for the network. On success the
    // temp entry is swapped for the real server response. On failure it is
    // removed, leaving state clean.
    const tmpId = `tmp-${Date.now()}`
    const tmpCollection = { id: tmpId, name }
    setCollections(prev => [...prev, tmpCollection])

    try {
      const res = await apiFetch('/collections', {
        method: 'POST', body: JSON.stringify({ name }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to create collection')
      const created = await res.json()
      // Replace the temporary entry with the real one from the server
      setCollections(prev => prev.map(c => c.id === tmpId ? created : c))
      return created
    } catch {
      // Rollback: remove the optimistic entry
      setCollections(prev => prev.filter(c => c.id !== tmpId))
      return null
    }
  }

  async function handleRenameCollection(id, newName) {
    const prev = collections
    setCollections(cs => cs.map(c => c.id === id ? { ...c, name: newName } : c))
    // Also update the view if we're inside this collection
    setView(v => typeof v === 'object' && v.id === id ? { ...v, name: newName } : v)
    try {
      const res = await apiFetch(`/collections/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to rename collection')
    } catch {
      setCollections(prev)
    }
  }

  async function handleDeleteCollection(id) {
    // Optimistic update: remove the collection and its album memberships from
    // state immediately. Keep a snapshot of both for rollback if the API call
    // fails, so the UI is never left in a broken / inconsistent state.
    let removedCollection
    setCollections(prev => {
      removedCollection = prev.find(c => c.id === id)
      return prev.filter(c => c.id !== id)
    })

    const prevAlbumCollectionMap = albumCollectionMap
    removeCollectionFromMap(id)

    try {
      const res = await apiFetch(`/collections/${id}`, { method: 'DELETE' }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to delete collection')
    } catch {
      // Rollback: restore the removed collection and its album memberships
      if (removedCollection) {
        setCollections(prev => [...prev, removedCollection])
      }
      setAlbumCollectionMap(prevAlbumCollectionMap)
    }
  }

  // Membership changed (bulk add, add/remove album, delete…): refresh the
  // mosaic covers in the background with one request, debounced.
  useEffect(() => {
    if (!coversLoaded.current) return
    if (skipCoverRefresh.current) {
      skipCoverRefresh.current = false
      return
    }
    const t = setTimeout(async () => {
      const index = await fetchCollectionAlbumIndex()
      if (index) setCollectionCovers(coversFromIndex(index))
    }, 400)
    return () => clearTimeout(t)
  }, [albumCollectionMap])  // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchCollectionAlbumIndex() {
    try {
      const res = await apiFetch('/collections/album-index', {}, sessionRef.current)
      if (!res.ok) return null
      const data = await res.json()
      const index = data?.collections
      return index && typeof index === 'object' && !Array.isArray(index) ? index : null
    } catch {
      return null
    }
  }

  async function handleEnterCollection(collection) {
    const res = await apiFetch(`/collections/${collection.id}/albums`, {}, sessionRef.current)
    const data = await res.json()
    setCollectionAlbums(flattenArtists(data.albums || []))
    if (data.albums) {
      addAlbumsToCollection(collection.id, data.albums.map(a => a.service_id))
    }
    setView(collection)
  }

  // Track lists are cached for the session (#232).
  const handleFetchTracks = useCallback((albumId) => cachedTracks(albumId, async (id) => {
    const res = await apiFetch(`/library/albums/${id}/tracks`, {}, sessionRef.current)
    const data = await res.json()
    return data.tracks
  }), [])

  // Album page (#208). Clicking an album anywhere opens it over the current
  // view; Back returns to that view as it was. Library-cache fields render at
  // once; tracks and play stats load when the page opens.
  const [detailsAlbumId, setDetailsAlbumId] = useState(null)
  // Album object from the caller, used when the album is not in the library
  // cache (e.g. a Home "Related" tile).
  const [detailsFallback, setDetailsFallback] = useState(null)
  const [detailsTracks, setDetailsTracks] = useState(null)
  const [detailsStats, setDetailsStats] = useState(null)
  const openAlbum = useCallback((albumId, album = null) => {
    setDetailsFallback(album)
    setDetailsAlbumId(albumId)
    setSearchOpen(false)
    setNowPlayingOpen(false)
  }, [])
  const closeAlbum = useCallback(() => setDetailsAlbumId(null), [])
  // Navigating to another view (tab, artist, collection) leaves the album page.
  useEffect(() => { setDetailsAlbumId(null) }, [view])

  useEffect(() => {
    setDetailsTracks(null)
    setDetailsStats(null)
    if (!detailsAlbumId) return
    let cancelled = false
    handleFetchTracks(detailsAlbumId)
      .then(tracks => { if (!cancelled) setDetailsTracks(tracks || []) })
      .catch(() => { if (!cancelled) setDetailsTracks([]) })
    apiFetch(`/library/albums/${detailsAlbumId}/stats`, {}, sessionRef.current)
      .then(r => r.json())
      .then(stats => { if (!cancelled) setDetailsStats(stats) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [detailsAlbumId, handleFetchTracks])

  const playingIdRef = useRef(playingId)
  playingIdRef.current = playingId
  const isPlayingRef = useRef(playback.is_playing)
  isPlayingRef.current = playback.is_playing

  const serviceType = localStorage.getItem('music_service_type') || 'spotify'

  const handlePlay = useCallback(async (albumId) => {
    // Apple Music: deep-link to the native app instead of controlling playback
    if (serviceType === 'apple_music') {
      const album = albums.find(a => a.service_id === albumId) ||
                    collectionAlbums.find(a => a.service_id === albumId)
      const url = album?.catalog_url || `https://music.apple.com/album/${albumId}`
      window.open(url, '_blank')
      // Log the play intent for history/recommendations
      apiFetch('/home/history/log', {
        method: 'POST',
        body: JSON.stringify({ album_id: albumId }),
      }, sessionRef.current).catch(() => {})
      return null
    }

    // Spotify: existing playback control via backend
    if (playingIdRef.current === albumId && isPlayingRef.current) {
      await pause()
      return null
    } else {
      const contextUri = `spotify:album:${albumId}`
      const prevPlayingId = playingIdRef.current
      setPlayingId(albumId) // optimistic
      const err = await play(contextUri)
      if (err) {
        setPlayingId(prevPlayingId) // revert
        if (err === 'no_device') {
          setPendingPlayIntent({ type: 'album', contextUri, albumId })
          setDevicePickerOpen(true)
        } else if (err === 'restricted_device') {
          setPlaybackMessage({ code: 'RESTRICTED', text: 'This device restricts API playback. Start playing in Spotify first, then control it here.' })
          setTimeout(() => setPlaybackMessage(null), 6000)
        } else {
          setPlaybackMessage({ code: 'PLAY_FAILED', text: "Couldn't start playback. Try again." })
          setTimeout(() => setPlaybackMessage(null), 4000)
        }
      }
      if (!err) {
        apiFetch('/home/history/log', {
          method: 'POST',
          body: JSON.stringify({ album_id: albumId }),
        }, sessionRef.current).catch(() => {})
        setListenCounts(prev => ({
          ...prev,
          [albumId]: (prev[albumId] || 0) + 1,
        }))
      }
      return err
    }
  }, [play, pause, serviceType, albums, collectionAlbums])

  const handlePlayRef = useRef(handlePlay)
  handlePlayRef.current = handlePlay

  async function handlePlayCollection() {
    if (!isInCollection || !collectionAlbums.length) return
    const albumIds = collectionAlbums.map(a => a.service_id)
    setCollectionPlayback({ collectionId: view.id, albumIds, currentIndex: 0 })
    await handlePlay(albumIds[0])
  }

  const handleModalDeviceSelected = useCallback(async (deviceId) => {
    setConnectingDeviceId(deviceId)
    const intent = pendingPlayIntent
    if (!intent) {
      await transferPlayback(deviceId)
      setConnectingDeviceId(null)
      setDevicePickerOpen(false)
      return
    }

    let err
    if (intent.type === 'album') {
      setPlayingId(intent.albumId)
      err = await transferPlayback(deviceId)
      if (!err) {
        // Retry play up to 3 times — device may not be active yet after transfer
        for (let attempt = 0; attempt < 3; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 500))
          err = await play(intent.contextUri)
          if (err !== 'no_device') break
        }
      }
      if (err) setPlayingId(null)
    } else if (intent.type === 'track') {
      err = await transferPlayback(deviceId)
      if (!err) {
        // Retry playTrack up to 3 times — device may not be active yet after transfer
        for (let attempt = 0; attempt < 3; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 500))
          err = await playTrack(intent.trackUri)
          if (err !== 'no_device') break
        }
      }
    }

    setConnectingDeviceId(null)
    if (err === 'no_device') {
      // Reopen picker with same intent
      setPendingPlayIntent(intent)
      setDevicePickerOpen(true)
    } else if (err === 'restricted_device') {
      setPickerRestrictedDevice(true)
      // Keep picker open with same intent
      setPendingPlayIntent(intent)
      setDevicePickerOpen(true)
    } else {
      // Success
      setDevicePickerOpen(false)
      setPendingPlayIntent(null)
      setPickerRestrictedDevice(false)
    }
  }, [pendingPlayIntent, transferPlayback, play, playTrack])

  const handlePlayTrack = useCallback(async (trackUri) => {
    const err = await playTrack(trackUri)
    if (err === 'no_device') {
      setPendingPlayIntent({ type: 'track', trackUri })
      setDevicePickerOpen(true)
    }
    return err
  }, [playTrack])

  function handleArtistClick(artistName) {
    setView('library')
    setLibrarySubView('artists')
    setTargetArtist(artistName)
  }

  /**
   * Toggle an album into/out of a collection.
   * add=true  → add album to collection
   * add=false → remove album from collection
   */
  const handleToggleCollection = useCallback(async (albumId, collectionId, add) => {
    if (add) {
      await apiFetch(`/collections/${collectionId}/albums`, {
        method: 'POST',
        body: JSON.stringify({ service_id: albumId }),
      }, sessionRef.current)
      addAlbumsToCollection(collectionId, [albumId])
    } else {
      await apiFetch(`/collections/${collectionId}/albums/${albumId}`, { method: 'DELETE' }, sessionRef.current)
      removeAlbumFromCollection(collectionId, albumId)
    }
  }, [addAlbumsToCollection, removeAlbumFromCollection])

  async function handleReorderCollectionAlbums(albumIds) {
    // Optimistic reorder: rearrange collectionAlbums to match the new order
    const albumMap = Object.fromEntries(collectionAlbums.map(a => [a.service_id, a]))
    setCollectionAlbums(albumIds.map(id => albumMap[id]).filter(Boolean))

    try {
      const res = await apiFetch(`/collections/${view.id}/albums/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ album_ids: albumIds }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to reorder')
    } catch {
      // Re-fetch server order on failure
      const res = await apiFetch(`/collections/${view.id}/albums`, {}, sessionRef.current)
      const data = await res.json()
      setCollectionAlbums(flattenArtists(data.albums || []))
    }
  }

  async function handleReorderCollections(collectionIds) {
    // Optimistic reorder: rearrange collections to match the new order
    const colMap = Object.fromEntries(collections.map(c => [c.id, c]))
    setCollections(collectionIds.map(id => colMap[id]).filter(Boolean))

    try {
      const res = await apiFetch('/collections/reorder', {
        method: 'PUT',
        body: JSON.stringify({ collection_ids: collectionIds }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to reorder collections')
    } catch {
      // Re-fetch server order on failure
      const res = await apiFetch('/collections', {}, sessionRef.current)
      const data = await res.json()
      setCollections(Array.isArray(data) ? data : [])
    }
  }

  async function handleUpdateCollectionDescription(collectionId, description) {
    await apiFetch(`/collections/${collectionId}/description`, {
      method: 'PUT',
      body: JSON.stringify({ description }),
    }, sessionRef.current)
    setCollections(prev => prev.map(c =>
      c.id === collectionId ? { ...c, description } : c
    ))
  }

  // Re-fetch the tag tree from the backend. Used after any tag mutation so the
   // sidebar / tag manager / picker all reflect the new state.
  const refreshTags = useCallback(async () => {
    try {
      const tagsRaw = await apiFetch('/tags', {}, sessionRef.current).then(r => r.json())
      setTags(Array.isArray(tagsRaw) ? tagsRaw : [])
    } catch {
      // non-fatal — leave existing tag state
    }
  }, [])

  // Re-fetch the collection<->tag membership map. Used after a tag delete (which
   // cascades into collection_tags) and after a collection's tag-set is edited.
  const refreshCollectionTagsMap = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('collection_tags')
        .select('collection_id, tag_id')
      if (error) return
      const map = {}
      for (const row of data || []) {
        if (!map[row.collection_id]) map[row.collection_id] = []
        map[row.collection_id].push(row.tag_id)
      }
      setCollectionTagsMap(map)
    } catch {
      // non-fatal
    }
  }, [])

  async function handleCreateTag({ name, parent_tag_id }) {
    const res = await apiFetch('/tags', {
      method: 'POST',
      body: JSON.stringify({ name, parent_tag_id: parent_tag_id ?? null }),
    }, sessionRef.current)
    if (!res.ok) return null
    const created = await res.json()
    await refreshTags()
    return created
  }

  async function handleRenameTag(tagId, name) {
    await apiFetch(`/tags/${tagId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }, sessionRef.current)
    await refreshTags()
  }

  async function handleDeleteTag(tagId) {
    await apiFetch(`/tags/${tagId}`, { method: 'DELETE' }, sessionRef.current)
    // Children cascade-delete on the server, which can free collection_tag rows.
    await Promise.all([refreshTags(), refreshCollectionTagsMap()])
    if (selectedTagId === tagId) setSelectedTagId(null)
  }

  async function handleMoveTag(tagId, { parent_tag_id, position }) {
    await apiFetch(`/tags/${tagId}/move`, {
      method: 'PUT',
      body: JSON.stringify({ parent_tag_id: parent_tag_id ?? null, position }),
    }, sessionRef.current)
    await refreshTags()
  }

  async function handleReorderTags(parent_tag_id, tagIds) {
    await apiFetch('/tags/reorder', {
      method: 'PUT',
      body: JSON.stringify({ parent_tag_id: parent_tag_id ?? null, tag_ids: tagIds }),
    }, sessionRef.current)
    await refreshTags()
  }

  // Folder membership for a collection (a folder is a tag). Applied
  // optimistically so the folder picker feels instant; rolled back if the
  // PUT fails.
  async function handleSetCollectionTags(collectionId, nextIds) {
    let previous
    setCollectionTagsMap(prev => {
      previous = prev[collectionId]
      return { ...prev, [collectionId]: nextIds }
    })
    const rollback = () => setCollectionTagsMap(prev => ({ ...prev, [collectionId]: previous ?? [] }))
    try {
      const res = await apiFetch(`/collections/${collectionId}/tags`, {
        method: 'PUT',
        body: JSON.stringify({ tag_ids: nextIds }),
      }, sessionRef.current)
      if (!res.ok) rollback()
    } catch {
      rollback()
    }
  }

  // Collections browser "+" menu: new collection lands in the current folder
  // (a folder is a tag, so membership is a collection_tags row).
  async function handleCreateCollectionInFolder(name, folderId) {
    const created = await handleCreateCollection(name)
    if (created && folderId) await handleSetCollectionTags(created.id, [folderId])
    return created
  }

  async function handleCreateFolder(name, parentId) {
    return handleCreateTag({ name, parent_tag_id: parentId ?? null })
  }

  function handleToggleSelect(albumId) {
    setSelectedAlbumIds(prev =>
      prev.includes(albumId) ? prev.filter(id => id !== albumId) : [...prev, albumId]
    )
  }

  function handleClearSelection() {
    setSelectedAlbumIds([])
  }

  function handleClosePicker() {
    setPickerAlbumIds(null)
  }

  async function handleBulkAdd(collectionId) {
    const ids = [...selectedAlbumIds]
    try {
      const res = await apiFetch(`/collections/${collectionId}/albums/bulk`, {
        method: 'POST',
        body: JSON.stringify({ service_ids: ids }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to bulk add albums')
      const data = await res.json()
      // Update albumCollectionMap
      addAlbumsToCollection(collectionId, ids)
      // Use server-reported count if available, otherwise re-count
      if (data.album_count != null) {
        setCollections(prev => prev.map(c =>
          c.id === collectionId ? { ...c, album_count: data.album_count } : c
        ))
      }
      setSelectedAlbumIds([])
    } catch (err) {
      console.error('Bulk add failed:', err)
    }
  }

  // --- Labels (#210) ---

  async function handleSetLabelAlias(rawKey, canonical) {
    const prev = labelAliases
    setLabelAliases(a => ({ ...a, [rawKey]: canonical }))
    try {
      const res = await apiFetch(`/labels/aliases/${encodeURIComponent(rawKey)}`, {
        method: 'PUT', body: JSON.stringify({ canonical }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to save label alias')
    } catch {
      setLabelAliases(prev)
    }
  }

  async function handleDeleteLabelAlias(rawKey) {
    const prev = labelAliases
    setLabelAliases(a => {
      const next = { ...a }
      delete next[rawKey]
      return next
    })
    try {
      const res = await apiFetch(`/labels/aliases/${encodeURIComponent(rawKey)}`, { method: 'DELETE' }, sessionRef.current)
      if (!res.ok && res.status !== 404) throw new Error('Failed to delete label alias')
    } catch {
      setLabelAliases(prev)
    }
  }

  async function handleMakeCollectionFromAlbums(name, albumIds) {
    const created = await handleCreateCollection(name)
    if (!created) return null
    try {
      const res = await apiFetch(`/collections/${created.id}/albums/bulk`, {
        method: 'POST',
        body: JSON.stringify({ service_ids: albumIds }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to add albums to new collection')
      const data = await res.json()
      addAlbumsToCollection(created.id, albumIds)
      setCollections(prev => prev.map(c =>
        c.id === created.id ? { ...c, album_count: data.album_count ?? albumIds.length } : c
      ))
      return created
    } catch {
      return null
    }
  }

  // Auto-advance to next album when current album finishes in collection playback
  useEffect(() => {
    const cp = collectionPlaybackRef.current
    if (!cp) return

    const currentAlbumId = cp.albumIds[cp.currentIndex]
    const currentAlbum = albums.find(a => a.service_id === currentAlbumId) ||
                         collectionAlbums.find(a => a.service_id === currentAlbumId)
    if (!currentAlbum) return

    const playbackAlbumServiceId = playback.track?.album_service_id
    const playbackAlbumName = playback.track?.album
    const isCurrentAlbumPlaying = playbackAlbumServiceId
      ? playbackAlbumServiceId === currentAlbum.service_id
      : playbackAlbumName === currentAlbum.name

    if (!isCurrentAlbumPlaying && playingIdRef.current === currentAlbumId) {
      const nextIndex = cp.currentIndex + 1
      if (nextIndex < cp.albumIds.length) {
        setCollectionPlayback(prev => prev ? { ...prev, currentIndex: nextIndex } : null)
        handlePlayRef.current(cp.albumIds[nextIndex])
      } else {
        setCollectionPlayback(null)
      }
    }
  }, [playback.track?.album_service_id, playback.track?.album, playback.is_playing])

  // Clear collection playback if we navigate to a different collection
  useEffect(() => {
    if (collectionPlayback && isInCollection && view.id !== collectionPlayback.collectionId) {
      setCollectionPlayback(null)
    }
  }, [view])

  // Auth gate
  const isSpotifyCallback = window.location.pathname === '/auth/spotify/callback'
  const hasLocalClientId = !!localStorage.getItem('spotify_client_id')
  // Onboarding check state: 'idle' | 'checking' | 'needs_onboarding' | 'reconnecting' | 'ready'
  const [onboardingCheckState, setOnboardingCheckState] = useState(() => {
    if (!session) return 'idle'
    if (isSpotifyCallback) return 'needs_onboarding' // OnboardingWizard handles callback
    if (hasLocalClientId) return 'ready'
    return 'checking'
  })

  // Transition from 'idle' once session arrives
  useEffect(() => {
    if (onboardingCheckState !== 'idle' || !session) return
    if (isSpotifyCallback) {
      setOnboardingCheckState('needs_onboarding')
    } else if (hasLocalClientId) {
      setOnboardingCheckState('ready')
    } else {
      setOnboardingCheckState('checking')
    }
  }, [onboardingCheckState, session, isSpotifyCallback, hasLocalClientId])

  useEffect(() => {
    if (onboardingCheckState !== 'checking' || !session) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await apiFetch('/auth/spotify-status', {}, session)
        if (cancelled) return
        if (!res.ok) {
          setOnboardingCheckState('needs_onboarding')
          return
        }
        const data = await res.json()
        if (data.has_credentials && data.client_id) {
          localStorage.setItem('spotify_client_id', data.client_id)
          setOnboardingCheckState('reconnecting')
          try {
            await spotifyAuth.initiateLogin(session?.access_token)
          } catch {
            if (!cancelled) setOnboardingCheckState('needs_onboarding')
          }
        } else {
          setOnboardingCheckState('needs_onboarding')
        }
      } catch {
        if (!cancelled) setOnboardingCheckState('needs_onboarding')
      }
    })()
    return () => { cancelled = true }
  }, [onboardingCheckState, session, spotifyAuth])

  // Backend says the stored Spotify token is missing or dead: drop the stale
  // local access token and send the user back through the connect flow.
  const [spotifyReauth, setSpotifyReauth] = useState(false)
  useEffect(() => {
    const onReauthRequired = () => {
      localStorage.removeItem('spotify_access_token')
      localStorage.removeItem('spotify_expires_at')
      setSpotifyReauth(true)
      setOnboardingCheckState('needs_onboarding')
    }
    window.addEventListener(SPOTIFY_REAUTH_EVENT, onReauthRequired)
    return () => window.removeEventListener(SPOTIFY_REAUTH_EVENT, onReauthRequired)
  }, [])

  // Backend says Spotify is rate-limiting us (quota exhausted or burst limit):
  // show a calm notice until the backoff ends. Polling pauses in api.js.
  const [spotifyRateLimitedUntil, setSpotifyRateLimitedUntil] = useState(0)
  useEffect(() => {
    const onRateLimited = (e) => setSpotifyRateLimitedUntil(e.detail?.until ?? 0)
    window.addEventListener(SPOTIFY_RATE_LIMITED_EVENT, onRateLimited)
    return () => window.removeEventListener(SPOTIFY_RATE_LIMITED_EVENT, onRateLimited)
  }, [])
  useEffect(() => {
    if (!spotifyRateLimitedUntil) return
    const timer = setTimeout(
      () => setSpotifyRateLimitedUntil(0),
      Math.max(0, spotifyRateLimitedUntil - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [spotifyRateLimitedUntil])
  const spotifyRateLimited = spotifyRateLimitedUntil > 0
  const rateLimitNotice = spotifyRateLimited && (
    <div
      role="status"
      className="px-4 py-2 bg-surface-2 border-b border-border text-sm text-text-dim text-center"
    >
      Spotify is rate-limiting us. Try again in a few minutes.
    </div>
  )

  // Re-run when session becomes available AND onboarding is complete
  useEffect(() => {
    if (hasSession && onboardingCheckState === 'ready') {
      loadData()
      // Warm the other views' code once the first screen is up (#232).
      prefetchViews()
    }
  }, [loadData, hasSession, onboardingCheckState])

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-gray-500">Loading…</div>
      </div>
    )
  }

  if (!session) {
    return <SignupScreen />
  }

  if (onboardingCheckState === 'checking' || onboardingCheckState === 'reconnecting') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-gray-500">Loading…</div>
      </div>
    )
  }

  if (onboardingCheckState === 'needs_onboarding' || isSpotifyCallback) {
    return (
      <OnboardingWizard
        session={session}
        reauth={spotifyReauth}
        onComplete={() => window.location.reload()}
      />
    )
  }

  if (error) return (
    <div className="p-8">
      {spotifyRateLimited
        ? <p className="text-text-dim">Spotify is rate-limiting us. Try again in a few minutes.</p>
        : <p className="text-[#f88]">Error: {error}</p>}
      <button
        onClick={loadData}
        disabled={albumsLoading}
        className="mt-4 px-5 py-2 bg-surface-2 text-text border border-border rounded-lg text-base disabled:text-text-dim disabled:cursor-default transition-colors duration-150 hover:bg-hover"
      >
        {albumsLoading ? 'Loading…' : 'Retry'}
      </button>
    </div>
  )

  const detailsAlbum = detailsAlbumId
    ? albums.find(a => a.service_id === detailsAlbumId)
      || collectionAlbums.find(a => a.service_id === detailsAlbumId)
      || (detailsFallback?.service_id === detailsAlbumId ? detailsFallback : null)
    : null
  let albumPage = null
  if (detailsAlbum) {
    const memberIds = albumCollectionMap[detailsAlbumId] || []
    const detailsCollections = collections.filter(c => memberIds.includes(c.id))
    const folderIds = new Set(memberIds.flatMap(cid => collectionTagsMap[cid] || []))
    albumPage = (
      <AlbumPage
        key={detailsAlbumId}
        album={detailsAlbum}
        tracks={detailsTracks}
        stats={detailsStats}
        collections={detailsCollections}
        folders={tags.filter(t => folderIds.has(t.id))}
        playingTrackName={nowPlayingServiceId === detailsAlbumId ? (playback.track?.name ?? null) : null}
        backLabel={albumBackLabel(view)}
        onBack={closeAlbum}
        onPlay={handlePlay}
        onPlayTrack={handlePlayTrack}
        onArtistClick={(name) => { closeAlbum(); handleArtistClick(name) }}
        onOpenCollection={(id) => {
          const collection = collections.find(c => c.id === id)
          closeAlbum()
          if (collection) handleEnterCollection(collection)
        }}
      />
    )
  }

  // Mobile layout
  if (isMobile) {
    const miniBarVisible = playback.track || (!playback.device && !playback.is_playing)
    return (
      <div className="app flex flex-col h-dvh">
        {rateLimitNotice}
        <header className="sticky top-0 z-[100] bg-surface border-b border-border flex items-center px-4 py-2 gap-3" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <h1 className="flex-1 text-base">Bummer</h1>
          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="bg-transparent border-none p-1.5 cursor-pointer transition-colors duration-150 text-text-dim hover:text-text"
            title="Search"
            style={{ visibility: (view === 'library' || view === 'collections') ? 'visible' : 'hidden' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
          <button
            onClick={() => { closeAlbum(); setView('settings') }}
            aria-label="Settings"
            className={`bg-transparent border-none p-1.5 cursor-pointer transition-colors duration-150 ${view === 'settings' ? 'text-text' : 'text-text-dim hover:text-text'}`}
            title="Settings"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </header>

        <div data-testid="mobile-content-area" className="relative flex-1 overflow-hidden flex flex-col" style={{ paddingBottom: miniBarVisible ? 'calc(106px + env(safe-area-inset-bottom, 0px))' : 'calc(50px + env(safe-area-inset-bottom, 0px))' }}>
          {albumPage}
          {view === 'home' && (
            <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
              <HomePage onPlay={handlePlay} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} onOpenAlbum={openAlbum} />
            </div>
          )}

          {view === 'library' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <TabBar
                tabs={[
                  { id: 'albums', label: 'Albums' },
                  { id: 'artists', label: 'Artists' },
                  { id: 'labels', label: 'Labels' },
                ]}
                activeTab={librarySubView}
                onTabChange={setLibrarySubView}
              />
              <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
                {albumsLoading && albums.length === 0 ? (
                  <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                    <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
                  </div>
                ) : librarySubView === 'albums' ? (
                  <AlbumTable
                    albums={albums}
                    loading={albumsLoading}
                    onFetchTracks={handleFetchTracks}
                    onOpenAlbum={openAlbum}
                    onPlay={handlePlay}
                    onPlayTrack={handlePlayTrack}
                    playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                    playingTrackName={playback.track?.name ?? null}
                    albumCollectionMap={albumCollectionMap}
                    selectedIds={selectedAlbumIdSet}
                    onToggleSelect={handleToggleSelect}
                    onArtistClick={handleArtistClick}
                    listenCounts={listenCounts}
                    scrollKey="library-albums"
                  />
                ) : librarySubView === 'artists' ? (
                  <ArtistsView
                    albums={albums}
                    search=""
                    onFetchTracks={handleFetchTracks}
                    onOpenAlbum={openAlbum}
                    onPlay={handlePlay}
                    onPlayTrack={handlePlayTrack}
                    playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                    playingTrackName={playback.track?.name ?? null}
                    albumCollectionMap={albumCollectionMap}
                    selectedIds={selectedAlbumIdSet}
                    onToggleSelect={handleToggleSelect}
                    targetArtist={targetArtist}
                    onClearTargetArtist={() => setTargetArtist(null)}
                    listenCounts={listenCounts}
                    artistImages={artistImages}
                    aliases={labelAliases}
                    onMakeCollection={handleMakeCollectionFromAlbums}
                    onOpenCollection={handleEnterCollection}
                  />
                ) : (
                  <LabelsView
                    albums={albums}
                    search=""
                    onFetchTracks={handleFetchTracks}
                    onOpenAlbum={openAlbum}
                    onPlay={handlePlay}
                    onPlayTrack={handlePlayTrack}
                    playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                    playingTrackName={playback.track?.name ?? null}
                    albumCollectionMap={albumCollectionMap}
                    selectedIds={selectedAlbumIdSet}
                    onToggleSelect={handleToggleSelect}
                    onArtistClick={handleArtistClick}
                    listenCounts={listenCounts}
                    aliases={labelAliases}
                    onSetAlias={handleSetLabelAlias}
                    onDeleteAlias={handleDeleteLabelAlias}
                    onMakeCollection={handleMakeCollectionFromAlbums}
                    onOpenCollection={handleEnterCollection}
                  />
                )}
              </div>
            </div>
          )}

          {view === 'collections' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {collectionsLoading && collections.length === 0 ? (
                <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                  <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
                </div>
              ) : (
              <CollectionsPane
                collections={collections}
                onEnter={handleEnterCollection}
                onDelete={handleDeleteCollection}
                onRename={handleRenameCollection}
                albumsByCollection={collectionCovers}
                albumCollectionMap={albumCollectionMap}
                collectionsForPicker={collections}
                session={session}
                onBulkAdd={async (collectionId, albumIds) => {
                  const res = await apiFetch(`/collections/${collectionId}/albums/bulk`, {
                    method: 'POST',
                    body: JSON.stringify({ service_ids: albumIds }),
                  }, sessionRef.current)
                  if (!res.ok) throw new Error('Failed to bulk add')
                  const data = await res.json()
                  addAlbumsToCollection(collectionId, albumIds)
                  if (data.album_count != null) {
                    setCollections(prev => prev.map(c =>
                      c.id === collectionId ? { ...c, album_count: data.album_count } : c
                    ))
                  }
                }}
                onCreateCollection={handleCreateCollectionInFolder}
              onCreateFolder={handleCreateFolder}
                onReorder={handleReorderCollections}
                tags={tags}
                selectedTagId={selectedTagId}
                onSelectTag={setSelectedTagId}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onManageTags={handleEnterCollection}
                onOpenTagManager={() => setView('tag-manager')}
                collectionTagsMap={collectionTagsMap}
              />
              )}
            </div>
          )}

          {view === 'digest' && (
            <div className="flex-1 overflow-hidden">
              <DigestView onPlay={handlePlay} session={session} onOpenAlbum={openAlbum} />
            </div>
          )}

          {view === 'tag-manager' && (
            <div className="flex-1 overflow-hidden">
              <TagManagerPage
                tags={tags}
                onCreate={handleCreateTag}
                onRename={handleRenameTag}
                onDelete={handleDeleteTag}
                onMove={handleMoveTag}
                onReorder={handleReorderTags}
                onClose={() => setView('collections')}
              />
            </div>
          )}

          {isInCollection && (
            <div className="flex flex-col flex-1 overflow-hidden">
              <CollectionDetailHeader
                name={view.name}
                description={view.description ?? null}
                albumCount={collectionAlbums.length}
                onBack={() => setView('collections')}
                onDescriptionChange={(desc) => handleUpdateCollectionDescription(view.id, desc)}
                onRename={(newName) => handleRenameCollection(view.id, newName)}
                onPlay={handlePlayCollection}
                allTags={tags}
                selectedTagIds={collectionTagsMap[view.id] ?? []}
                onTagsChange={(nextIds) => handleSetCollectionTags(view.id, nextIds)}
                onCreateTag={handleCreateFolder}
              />
              <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
                <AlbumTable
                  albums={collectionAlbums}
                  loading={false}
                  onFetchTracks={handleFetchTracks}
                  onOpenAlbum={openAlbum}
                  onPlay={handlePlay}
                  onPlayTrack={handlePlayTrack}
                  playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                  playingTrackName={playback.track?.name ?? null}
                  albumCollectionMap={albumCollectionMap}
                  selectedIds={selectedAlbumIdSet}
                  onToggleSelect={handleToggleSelect}
                  reorderable
                  onReorder={handleReorderCollectionAlbums}
                  onArtistClick={handleArtistClick}
                  listenCounts={listenCounts}
                  scrollKey={`collection:${view.id}`}
                />
              </div>
            </div>
          )}

          {view === 'settings' && (
            <SettingsPage onLogout={handleLogout} session={session} />
          )}
        </div>

        {selectedAlbumIds.length > 0 && (
          <BulkAddBar
            selectedAlbums={selectedAlbumIds.map(id => [...albums, ...collectionAlbums].find(a => a.service_id === id)).filter(Boolean)}
            onOpenPicker={() => setPickerAlbumIds([...selectedAlbumIds])}
            onClear={handleClearSelection}
            bottomOffset={miniBarVisible ? 106 : 50}
          />
        )}

        {pickerAlbumIds && (
          <CollectionPicker
            albumIds={pickerAlbumIds}
            collections={collections}
            albumCollectionMap={albumCollectionMap}
            onBulkAdd={(collectionId) => {
              handleBulkAdd(collectionId)
              setPickerAlbumIds(null)
            }}
            onCreate={handleCreateCollection}
            onClose={handleClosePicker}
          />
        )}

        <FullScreenNowPlaying
          detailsAlbum={nowPlayingDetailsAlbum}
          onOpenAlbum={openAlbum}
          open={nowPlayingOpen}
          onClose={() => setNowPlayingOpen(false)}
          state={playback}
          onPlay={play}
          onPause={pause}
          onPrevious={previousTrack}
          onNext={nextTrack}
          onSetVolume={setVolume}
          onFetchTracks={handleFetchTracks}
          onPlayTrack={handlePlayTrack}
          albumSpotifyId={nowPlayingServiceId}
          albumImageUrl={nowPlayingImageUrl}
          onFetchDevices={fetchDevices}
          onTransferPlayback={transferPlayback}
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
          onSeek={seek}
        />

        <MiniPlaybackBar
          state={playback}
          albumImageUrl={nowPlayingImageUrl}
          onPlayPause={() => playback.is_playing ? pause() : play()}
          onExpand={() => setNowPlayingOpen(true)}
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
        />

        <BottomTabBar
          activeTab={view === 'home' || view === 'library' || view === 'collections' || view === 'digest' ? view : view === 'settings' ? null : 'collections'}
          onTabChange={(tab) => {
            closeAlbum()
            setView(tab)
            setSearch('')
            setSearchOpen(false)
          }}
          syncing={albumsLoading || syncing}
          collectionsLoading={collectionsLoading}
        />

        {searchOpen && (
          <SearchOverlay
            mode={view === 'collections' ? 'collections' : librarySubView === 'artists' ? 'artists' : 'albums'}
            albums={albums}
            collections={collections}
            onClose={() => { setSearchOpen(false); setSearch('') }}
            onPlay={handlePlay}
            onOpenAlbum={openAlbum}
            playback={playback}
            albumCollectionMap={albumCollectionMap}
            selectedIds={selectedAlbumIdSet}
            onToggleSelect={handleToggleSelect}
            onArtistClick={handleArtistClick}
            onSelectArtist={(name) => { setTargetArtist(name); setSearchOpen(false) }}
            onEnterCollection={(col) => { handleEnterCollection(col); setSearchOpen(false) }}
            bottomOffset="calc(106px + env(safe-area-inset-bottom, 0px))"
          />
        )}
        {(devicePickerOpen || pendingPlayIntent) && (
          <DevicePicker
            onClose={() => { setDevicePickerOpen(false); setPendingPlayIntent(null); setPickerRestrictedDevice(false) }}
            onFetchDevices={fetchDevices}
            onDeviceSelected={handleModalDeviceSelected}
            restrictedDevice={pickerRestrictedDevice}
            connectingDeviceId={connectingDeviceId}
            bottom="calc(114px + env(safe-area-inset-bottom, 0px))"
          />
        )}
      </div>
    )
  }

  // Desktop layout
  return (
    <div className="app flex flex-col h-dvh">
      {rateLimitNotice}
      <header className="h-14 bg-surface border-b border-border flex items-center px-5 gap-6">
        <h1>Bummer</h1>
        <nav className="flex gap-1">
          <button
            className={`bg-transparent border-none text-sm cursor-pointer px-3 py-1.5 rounded transition-colors duration-150 hover:text-text hover:bg-hover${view === 'home' ? ' active text-text border-b-2 border-accent' : ' text-text-dim'}`}
            onClick={() => { closeAlbum(); setView('home'); setSearch('') }}
          >
            Home
          </button>
          <button
            className={`bg-transparent border-none text-sm cursor-pointer px-3 py-1.5 rounded transition-colors duration-150 hover:text-text hover:bg-hover${view === 'library' ? ' active text-text border-b-2 border-accent' : ' text-text-dim'}`}
            onClick={() => { closeAlbum(); setView('library'); setSearch('') }}
          >
            <span className={(albumsLoading || syncing) ? 'animate-pulse' : undefined}>Library</span>
          </button>
          {view === 'library' && (
            <LibraryViewToggle
              activeView={librarySubView}
              onViewChange={(v) => { closeAlbum(); setLibrarySubView(v) }}
              albumCount={albums.length}
              artistCount={artistCount}
              labelCount={labelCount}
            />
          )}
          <button
            className={`bg-transparent border-none text-sm cursor-pointer px-3 py-1.5 rounded transition-colors duration-150 hover:text-text hover:bg-hover${view === 'collections' || isInCollection ? ' active text-text border-b-2 border-accent' : ' text-text-dim'}`}
            onClick={() => { closeAlbum(); setView('collections'); setSearch('') }}
          >
            <span className={collectionsLoading ? 'animate-pulse' : undefined}>Collections</span>
          </button>
        </nav>
        {(view === 'library' || view === 'collections' || isInCollection) ? (
          <input
            className="ml-auto w-48 bg-surface-2 text-text border border-border rounded px-2.5 py-1 text-sm"
            placeholder="Search…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        ) : (
          <div className="ml-auto" />
        )}
        <button
          onClick={() => { closeAlbum(); setView('digest'); setSearch('') }}
          aria-label="Library digest"
          className={`bg-transparent border-none p-1.5 cursor-pointer transition-colors duration-150 ${view === 'digest' ? 'text-text' : 'text-text-dim hover:text-text'}`}
          title="Library Digest"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="2" y="1" width="12" height="14" rx="1" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="5" y1="5" x2="11" y2="5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="5" y1="8" x2="11" y2="8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="5" y1="11" x2="9" y2="11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
        <button
          onClick={() => { closeAlbum(); setView('settings') }}
          aria-label="Settings"
          className={`bg-transparent border-none p-1.5 cursor-pointer transition-colors duration-150 ${view === 'settings' ? 'text-text' : 'text-text-dim hover:text-text'}`}
          title="Settings"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </header>

      <div className="relative flex-1 overflow-hidden flex flex-col">
        {albumPage}
        {view === 'home' && (
          <div className="flex-1 overflow-y-auto pb-20">
            <HomePage onPlay={handlePlay} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} onOpenAlbum={openAlbum} />
          </div>
        )}

        {view === 'library' && (
          <div className="flex-1 overflow-y-auto pb-20">
            {albumsLoading && albums.length === 0 ? (
              <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
              </div>
            ) : librarySubView === 'albums' ? (
              <AlbumTable
                albums={filterAlbums(albums, search)}
                loading={albumsLoading}
                onFetchTracks={handleFetchTracks}
                onOpenAlbum={openAlbum}
                onPlay={handlePlay}
                onPlayTrack={handlePlayTrack}
                playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                playingTrackName={playback.track?.name ?? null}
                albumCollectionMap={albumCollectionMap}
                selectedIds={selectedAlbumIdSet}
                onToggleSelect={handleToggleSelect}
                onArtistClick={handleArtistClick}
                listenCounts={listenCounts}
                scrollKey="library-albums"
                filterKey={search}
              />
            ) : librarySubView === 'artists' ? (
              <ArtistsView
                albums={albums}
                search={search}
                onFetchTracks={handleFetchTracks}
                onOpenAlbum={openAlbum}
                onPlay={handlePlay}
                onPlayTrack={handlePlayTrack}
                playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                playingTrackName={playback.track?.name ?? null}
                albumCollectionMap={albumCollectionMap}
                selectedIds={selectedAlbumIdSet}
                onToggleSelect={handleToggleSelect}
                targetArtist={targetArtist}
                onClearTargetArtist={() => setTargetArtist(null)}
                listenCounts={listenCounts}
                artistImages={artistImages}
                aliases={labelAliases}
                onMakeCollection={handleMakeCollectionFromAlbums}
                onOpenCollection={handleEnterCollection}
              />
            ) : (
              <LabelsView
                albums={albums}
                search={search}
                onFetchTracks={handleFetchTracks}
                onOpenAlbum={openAlbum}
                onPlay={handlePlay}
                onPlayTrack={handlePlayTrack}
                playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                playingTrackName={playback.track?.name ?? null}
                albumCollectionMap={albumCollectionMap}
                selectedIds={selectedAlbumIdSet}
                onToggleSelect={handleToggleSelect}
                onArtistClick={handleArtistClick}
                listenCounts={listenCounts}
                aliases={labelAliases}
                onSetAlias={handleSetLabelAlias}
                onDeleteAlias={handleDeleteLabelAlias}
                onMakeCollection={handleMakeCollectionFromAlbums}
                onOpenCollection={handleEnterCollection}
              />
            )}
          </div>
        )}

        {view === 'collections' && (
          <div className="flex-1 flex flex-col overflow-hidden pb-20">
            {collectionsLoading && collections.length === 0 ? (
              <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
              </div>
            ) : (
            <CollectionsPane
              flat={!!search}
              collections={search ? collections.filter(c => {
                const q = search.toLowerCase()
                if (c.name.toLowerCase().includes(q)) return true
                return albums.some(a =>
                  (albumCollectionMap[a.service_id] || []).includes(c.id) &&
                  (a.name.toLowerCase().includes(q) ||
                   a.artists.some(artist => artist.toLowerCase().includes(q)))
                )
              }) : collections}
              onEnter={handleEnterCollection}
              onDelete={handleDeleteCollection}
              onRename={handleRenameCollection}
              albumsByCollection={collectionCovers}
              albumCollectionMap={albumCollectionMap}
              collectionsForPicker={collections}
              session={session}
              onBulkAdd={async (collectionId, albumIds) => {
                const res = await apiFetch(`/collections/${collectionId}/albums/bulk`, {
                  method: 'POST',
                  body: JSON.stringify({ service_ids: albumIds }),
                }, sessionRef.current)
                if (!res.ok) throw new Error('Failed to bulk add')
                const data = await res.json()
                addAlbumsToCollection(collectionId, albumIds)
                if (data.album_count != null) {
                  setCollections(prev => prev.map(c =>
                    c.id === collectionId ? { ...c, album_count: data.album_count } : c
                  ))
                }
              }}
              onCreateCollection={handleCreateCollectionInFolder}
              onCreateFolder={handleCreateFolder}
              onReorder={handleReorderCollections}
              tags={tags}
              selectedTagId={selectedTagId}
              onSelectTag={setSelectedTagId}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onManageTags={handleEnterCollection}
              onOpenTagManager={() => setView('tag-manager')}
              collectionTagsMap={collectionTagsMap}
            />
            )}
          </div>
        )}

        {view === 'digest' && (
          <div className="flex-1 overflow-y-auto pb-20">
            <DigestView onPlay={handlePlay} session={session} onOpenAlbum={openAlbum} />
          </div>
        )}

        {view === 'tag-manager' && (
          <div className="flex-1 overflow-hidden">
            <TagManagerPage
              tags={tags}
              onCreate={handleCreateTag}
              onRename={handleRenameTag}
              onDelete={handleDeleteTag}
              onMove={handleMoveTag}
              onReorder={handleReorderTags}
              onClose={() => setView('collections')}
            />
          </div>
        )}

        {isInCollection && (
          <div className="flex flex-col flex-1 overflow-hidden">
            <CollectionDetailHeader
              name={view.name}
              description={view.description ?? null}
              albumCount={filterAlbums(collectionAlbums, search).length}
              onBack={() => setView('collections')}
              onDescriptionChange={(desc) => handleUpdateCollectionDescription(view.id, desc)}
              onRename={(newName) => handleRenameCollection(view.id, newName)}
              onPlay={handlePlayCollection}
              allTags={tags}
              selectedTagIds={collectionTagsMap[view.id] ?? []}
              onTagsChange={(nextIds) => handleSetCollectionTags(view.id, nextIds)}
              onCreateTag={handleCreateFolder}
            />
            <div className="flex-1 overflow-y-auto pb-20">
              <AlbumTable
                albums={filterAlbums(collectionAlbums, search)}
                loading={false}
                onFetchTracks={handleFetchTracks}
                onOpenAlbum={openAlbum}
                onPlay={handlePlay}
                onPlayTrack={handlePlayTrack}
                playingId={indicatorAlbumId}
                    playbackPaused={!playback.is_playing}
                playingTrackName={playback.track?.name ?? null}
                selectedIds={selectedAlbumIdSet}
                onToggleSelect={handleToggleSelect}
                reorderable
                onReorder={handleReorderCollectionAlbums}
                onArtistClick={handleArtistClick}
                listenCounts={listenCounts}
                scrollKey={`collection:${view.id}`}
                filterKey={search}
              />
            </div>
          </div>
        )}

        {view === 'settings' && (
          <SettingsPage onLogout={handleLogout} session={session} />
        )}
      </div>
      {selectedAlbumIds.length > 0 && (
        <BulkAddBar
          selectedAlbums={selectedAlbumIds.map(id => [...albums, ...collectionAlbums].find(a => a.service_id === id)).filter(Boolean)}
          onOpenPicker={() => setPickerAlbumIds([...selectedAlbumIds])}
          onClear={handleClearSelection}
          bottomOffset={64}
        />
      )}
      {pickerAlbumIds && (
        <CollectionPicker
          albumIds={pickerAlbumIds}
          collections={collections}
          albumCollectionMap={albumCollectionMap}
          onBulkAdd={(collectionId) => {
            handleBulkAdd(collectionId)
            setPickerAlbumIds(null)
          }}
          onCreate={handleCreateCollection}
          onClose={handleClosePicker}
        />
      )}
      <NowPlayingPane
        detailsAlbum={nowPlayingDetailsAlbum}
        onOpenAlbum={openAlbum}
        state={playback}
        open={paneOpen}
        onClose={() => setPaneOpen(false)}
        onFetchTracks={handleFetchTracks}
        albumServiceId={nowPlayingServiceId}
        albumImageUrl={nowPlayingImageUrl}
        onPlayTrack={handlePlayTrack}
      />
      <PlaybackBar
        state={playback}
        onPlay={play}
        onPause={pause}
        onPrevious={previousTrack}
        onNext={nextTrack}
        onSetVolume={setVolume}
        onSeek={seek}
        paneOpen={paneOpen}
        onTogglePane={() => setPaneOpen(p => !p)}
        albumImageUrl={nowPlayingImageUrl}
        message={playbackMessage}
        nowPlayingServiceId={nowPlayingServiceId}
        onFocusAlbum={(id) => openAlbum(id, nowPlayingDetailsAlbum)}
        onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
      />
      {(devicePickerOpen || pendingPlayIntent) && (
        <DevicePicker
          onClose={() => { setDevicePickerOpen(false); setPendingPlayIntent(null); setPickerRestrictedDevice(false) }}
          onFetchDevices={fetchDevices}
          onDeviceSelected={handleModalDeviceSelected}
          restrictedDevice={pickerRestrictedDevice}
          connectingDeviceId={connectingDeviceId}
        />
      )}
    </div>
  )
}
