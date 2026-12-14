import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Normalize artist entries to plain strings. Backend may send either
// "Artist Name" or {"name": "Artist Name", "id": "..."} depending on
// cache state. This ensures the frontend always sees strings.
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
  BuiltInBins,
  BinPage,
  FolderManagerPage,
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
import { groupByLabel } from './lib/labels'
import LibraryViewToggle from './components/LibraryViewToggle'
import CollectionsViewToggle, { COLLECTIONS_VIEWS } from './components/CollectionsViewToggle'
import { buildDecadeBins, buildGenreBins } from './lib/builtInCollections'
import { useIsMobile } from './hooks/useIsMobile'
import { useAuth } from './hooks/useAuth'
import { useSpotifyAuth } from './hooks/useSpotifyAuth'
import { useCollectionMembership } from './hooks/useCollectionMembership'
import BulkAddBar from './components/BulkAddBar'
import TabBar from './components/TabBar'
import { apiFetch, SPOTIFY_REAUTH_EVENT, SPOTIFY_RATE_LIMITED_EVENT, SPOTIFY_UNAVAILABLE_EVENT } from './api'
import { errorFromResponse, errorKind, jsonOrThrow } from './errors'
import { notify } from './notices'
import Notices from './components/Notices'
import StatusBanner from './components/StatusBanner'
import ErrorState from './components/ErrorState'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { useCollectionsViewMode } from './hooks/useCollectionsViewMode'
const CACHE_KEY = 'bsi_albums_cache'
// How long the "Spotify isn't responding" banner stays up after the last
// spotify_unavailable answer. Playback polling re-arms it while Spotify is down.
const SPOTIFY_DOWN_BANNER_MS = 30_000
const SAVE_FAILED = 'Try again in a moment.'

const CONTROL_FAILED = "Couldn't reach Spotify. Try again."
const LIBRARY_EMPTY = "Your Spotify library has no saved albums yet. Save some in Spotify and they'll show up here after the next sync."
const COLLECTION_EMPTY = 'No albums in this collection yet.'

async function loadCollectionFoldersMap(session) {
  const res = await apiFetch('/collection-folders', {}, session)
  if (!res.ok) throw new Error('collection-folders failed')
  const data = await res.json()
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
}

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
  // Folder tree for the collections browser.
  const [folders, setFolders] = useState([])
  // Folder open in the collections browser (null = root).
  const [selectedFolderId, setSelectedFolderId] = useState(null)
  // Mosaic cache: { [collectionId]: [{ service_id, name, image_url }] } —
  // first covers per collection, kept at app level across tab switches.
  const [collectionCovers, setCollectionCovers] = useState({})
  // Set when albumCollectionMap is replaced by a fresh index (initial load),
  // so the membership-change effect below doesn't refetch what we just got.
  const skipCoverRefresh = useRef(false)
  const coversLoaded = useRef(false)
  // Map of collectionId -> folderId[] (folder membership), from GET /collection-folders.
  const [collectionFoldersMap, setCollectionFoldersMap] = useState({})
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
  const [collectionsError, setCollectionsError] = useState(null)
  const [search, setSearch] = useState('')
  const [focusAlbumRequest, setFocusAlbumRequest] = useState(null)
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
  // Playback errors: desktop shows them in the playback bar, mobile (no room
  // there) as a notice.
  const showPlaybackError = useCallback((text) => {
    if (isMobile) {
      notify(text, { key: 'playback-error' })
    } else {
      setPlaybackMessage({ code: 'PLAY_FAILED', text })
      setTimeout(() => setPlaybackMessage(null), 4000)
    }
  }, [isMobile])
  const showPlaybackErrorRef = useRef(showPlaybackError)
  showPlaybackErrorRef.current = showPlaybackError
  const [selectedAlbumIds, setSelectedAlbumIds] = useState([])
  const selectedAlbumIdSet = useMemo(() => new Set(selectedAlbumIds), [selectedAlbumIds])
  const [pickerAlbumIds, setPickerAlbumIds] = useState(null)
  const [targetArtist, setTargetArtist] = useState(null)
  const [artistImages, setArtistImages] = useState({})
  // Built-in collections (#260): Collections → Yours / Genres / Decades.
  const [collectionsSubView, setCollectionsSubViewRaw] = useState(() => {
    try {
      const stored = localStorage.getItem('collections_view')
      return COLLECTIONS_VIEWS.some(v => v.id === stored) ? stored : 'yours'
    } catch { return 'yours' }
  })
  const setCollectionsSubView = (val) => {
    try { localStorage.setItem('collections_view', val) } catch { /* storage unavailable */ }
    setCollectionsSubViewRaw(val)
  }
  // Artist name -> Spotify genres, for the Genres view. null until fetched.
  const [artistGenres, setArtistGenres] = useState(null)
  // Collection playback: null | { collectionId: string, albumIds: string[], currentIndex: number }
  const [collectionPlayback, setCollectionPlayback] = useState(null)
  const collectionPlaybackRef = useRef(null)
  collectionPlaybackRef.current = collectionPlayback
  // Track which view the user was on when they started playback
  const [playbackOrigin, setPlaybackOrigin] = useState(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const isInCollection = view !== 'home' && view !== 'library' && view !== 'collections' && view !== 'digest' && view !== 'settings' && view !== 'folder-manager'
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

    // Fetch folders in parallel with collections (non-fatal: a failure leaves the
    // sidebar empty rather than breaking the page).
    const foldersPromise = (async () => {
      try {
        const foldersRaw = await apiFetch('/folders', {}, sessionRef.current).then(jsonOrThrow)
        setFolders(Array.isArray(foldersRaw) ? foldersRaw : [])
      } catch {
        // swallow — keep whatever folders we already have
      }
    })()

    // Label rename/merge aliases (#210). Non-fatal: labels group without them.
    apiFetch('/labels/aliases', {}, sessionRef.current)
      .then(jsonOrThrow)
      .then(data => {
        if (data?.aliases && typeof data.aliases === 'object') setLabelAliases(data.aliases)
      })
      .catch(() => {})

    // Collection<->folder membership map: { collection_id: [folder_id] }.
    const collectionFoldersPromise = loadCollectionFoldersMap(sessionRef.current)
      .then(setCollectionFoldersMap)
      .catch(() => {}) // non-fatal

    // Start collections fetch immediately (parallel with sync)
    const collectionsPromise = (async () => {
      try {
        const collectionsRaw = await apiFetch('/collections', {}, sessionRef.current).then(jsonOrThrow)
        const collectionsData = Array.isArray(collectionsRaw) ? collectionsRaw : []
        setCollections(collectionsData)
        setCollectionsError(null)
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
      } catch (err) {
        // Collections fetch failed — keep any existing state. With nothing to
        // show, the Collections tab shows an error state rather than "No
        // collections yet".
        setCollectionsError(err)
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
      const cacheResp = await apiFetch('/library/albums', {}, sessionRef.current).then(jsonOrThrow)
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

      // Await collections + folders + memberships (already started in parallel)
      await Promise.all([collectionsPromise, foldersPromise, collectionFoldersPromise])
    } catch (err) {
      // If we had cached data, keep it visible and swallow the error — a
      // failed background sync shouldn't wipe a warm UI. On cold start the
      // user has nothing to show, so surface the error so they can retry.
      if (isColdStart) {
        setError(err)
      } else {
        console.warn('Background sync failed, keeping cached library:', err)
        // Offline, rate limiting and Spotify outages have their own banner;
        // anything else gets a notice so the stale library isn't a mystery.
        const kind = errorKind(err)
        if (!['offline', 'rate_limited', 'spotify_down', 'reauth'].includes(kind)) {
          notify("Couldn't refresh your library. Showing your saved copy.", {
            key: 'sync-failed',
            action: { label: 'Retry', onClick: () => loadDataRef.current?.() },
            durationMs: 8000,
          })
        }
      }
    } finally {
      setAlbumsLoading(false)
      setSyncing(false)
    }
  }, [])
  const loadDataRef = useRef(loadData)
  loadDataRef.current = loadData

  const hasSession = !!session

  // Fetch artist images when the artists view becomes active and albums are loaded
  const artistImagesFetched = useRef(false)
  useEffect(() => {
    if (librarySubView === 'artists' && albums.length > 0 && !artistImagesFetched.current) {
      artistImagesFetched.current = true
      apiFetch('/library/artist-images', {}, sessionRef.current)
        .then(jsonOrThrow)
        .then(data => setArtistImages(data.artist_images || {}))
        .catch(() => { artistImagesFetched.current = false })
    }
  }, [librarySubView, albums.length])

  // Fetch artist genres the first time Genres is opened, and again when the
  // library grows (new artists are looked up and cached server-side).
  const artistGenresFetchedFor = useRef(null)
  useEffect(() => {
    if (collectionsSubView !== 'genres' || albums.length === 0) return
    if (artistGenresFetchedFor.current === albums.length) return
    artistGenresFetchedFor.current = albums.length
    apiFetch('/library/artist-genres', {}, sessionRef.current)
      .then(jsonOrThrow)
      .then(data => setArtistGenres(data.artist_genres || {}))
      .catch(() => {
        artistGenresFetchedFor.current = null
        setArtistGenres(prev => prev ?? {})
        notify("Couldn't load genres. Try again in a moment.", { key: 'genres-failed' })
      })
  }, [collectionsSubView, albums.length])

  const genreBins = useMemo(() => buildGenreBins(albums, artistGenres || {}), [albums, artistGenres])
  const decadeBins = useMemo(() => buildDecadeBins(albums), [albums])
  const builtInBins = collectionsSubView === 'genres' ? genreBins : decadeBins

  // An open bin follows the library as it changes.
  const openBin = view?.builtin
    ? ([...genreBins, ...decadeBins].find(b => b.id === view.id) ?? view)
    : null

  function searchBins(bins) {
    if (!search) return bins
    const q = search.toLowerCase()
    return bins.filter(b => b.name.toLowerCase().includes(q) || b.albums.some(a =>
      a.name.toLowerCase().includes(q) || a.artists.some(artist => artist.toLowerCase().includes(q))))
  }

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
      notify(`Couldn't create “${name}”. ${SAVE_FAILED}`)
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
      setView(v => typeof v === 'object' && v.id === id ? { ...v, name: prev.find(c => c.id === id)?.name ?? v.name } : v)
      notify(`Couldn't rename the collection. ${SAVE_FAILED}`)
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
      notify(`Couldn't delete “${removedCollection?.name ?? 'that collection'}”. ${SAVE_FAILED}`)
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
  }, [albumCollectionMap])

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
    if (collection.builtin) {
      setView(collection)
      return
    }
    let data
    try {
      data = await apiFetch(`/collections/${collection.id}/albums`, {}, sessionRef.current).then(jsonOrThrow)
    } catch {
      // Opening it anyway would show an empty collection, which reads as
      // "your albums are gone". Stay put and say what happened.
      notify(`Couldn't open “${collection.name}”. ${SAVE_FAILED}`, { key: 'open-collection' })
      return
    }
    setCollectionAlbums(flattenArtists(data.albums || []))
    if (data.albums) {
      addAlbumsToCollection(collection.id, data.albums.map(a => a.service_id))
    }
    setView(collection)
  }

  // Track lists are cached for the session (#232). Never throws: on failure
  // the caller gets null (and the user a notice), so a track list spinner
  // can't spin forever.
  const handleFetchTracks = useCallback(async (albumId) => {
    try {
      return (await cachedTracks(albumId, async (id) => {
        const data = await apiFetch(`/library/albums/${id}/tracks`, {}, sessionRef.current).then(jsonOrThrow)
        return data.tracks ?? []
      })) ?? []
    } catch {
      notify("Couldn't load the track list. Try again.", { key: 'tracks-failed' })
      return null
    }
  }, [])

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
      const err = await pause()
      if (err === 'pause_failed') showPlaybackErrorRef.current(CONTROL_FAILED)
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
          showPlaybackErrorRef.current("Couldn't start playback. Try again.")
        }
      }
      if (!err) {
        setPlaybackOrigin(viewRef.current)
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
  // Skip/pause/seek/volume failures: say so instead of silently doing nothing.
  const guardedPause = useCallback(async () => {
    const err = await pause()
    if (err === 'pause_failed') showPlaybackErrorRef.current(CONTROL_FAILED)
    return err
  }, [pause])
  const guardControl = useCallback(fn => async (...args) => {
    const err = await fn(...args)
    if (err === 'control_failed') showPlaybackErrorRef.current(CONTROL_FAILED)
    return err
  }, [])
  const guardedPrevious = useMemo(() => guardControl(previousTrack), [guardControl, previousTrack])
  const guardedNext = useMemo(() => guardControl(nextTrack), [guardControl, nextTrack])
  const guardedSeek = useMemo(() => guardControl(seek), [guardControl, seek])
  const guardedSetVolume = useMemo(() => guardControl(setVolume), [guardControl, setVolume])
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

  const clearFocusAlbumRequest = useCallback(() => setFocusAlbumRequest(null), [])

  function handleFocusAlbum(albumId) {
    // AlbumTable reveals, scrolls to and highlights the album. Clear the
    // search so it cannot filter the album out. A new object every tap.
    setSearch('')
    setFocusAlbumRequest({ id: albumId })
    // If playback started from a collection, navigate back to that collection
    if (playbackOrigin && typeof playbackOrigin === 'object' && playbackOrigin.id) {
      setView(playbackOrigin)
      return
    }
    // Otherwise navigate to library albums view
    if (view !== 'library') {
      setView('library')
    }
    setLibrarySubView('albums')
  }

  /**
   * Toggle an album into/out of a collection.
   * add=true  → add album to collection
   * add=false → remove album from collection
   */
  const handleToggleCollection = useCallback(async (albumId, collectionId, add) => {
    try {
      if (add) {
        const res = await apiFetch(`/collections/${collectionId}/albums`, {
          method: 'POST',
          body: JSON.stringify({ service_id: albumId }),
        }, sessionRef.current)
        if (!res.ok) throw await errorFromResponse(res)
        addAlbumsToCollection(collectionId, [albumId])
      } else {
        const res = await apiFetch(`/collections/${collectionId}/albums/${albumId}`, { method: 'DELETE' }, sessionRef.current)
        if (!res.ok) throw await errorFromResponse(res)
        removeAlbumFromCollection(collectionId, albumId)
      }
    } catch {
      notify(`Couldn't update the collection. ${SAVE_FAILED}`)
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
      notify(`Couldn't save the new order. ${SAVE_FAILED}`, { key: 'reorder-failed' })
      // Re-fetch server order on failure
      try {
        const data = await apiFetch(`/collections/${view.id}/albums`, {}, sessionRef.current).then(jsonOrThrow)
        setCollectionAlbums(flattenArtists(data.albums || []))
      } catch { /* still unreachable: keep the local order on screen */ }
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
      notify(`Couldn't save the new order. ${SAVE_FAILED}`, { key: 'reorder-failed' })
      // Re-fetch server order on failure
      try {
        const data = await apiFetch('/collections', {}, sessionRef.current).then(jsonOrThrow)
        if (Array.isArray(data)) setCollections(data)
      } catch { /* still unreachable: keep the local order on screen */ }
    }
  }

  async function handleUpdateCollectionDescription(collectionId, description) {
    try {
      const res = await apiFetch(`/collections/${collectionId}/description`, {
        method: 'PUT',
        body: JSON.stringify({ description }),
      }, sessionRef.current)
      if (!res.ok) throw await errorFromResponse(res)
    } catch {
      notify(`Couldn't save the description. ${SAVE_FAILED}`)
      return
    }
    setCollections(prev => prev.map(c =>
      c.id === collectionId ? { ...c, description } : c
    ))
  }

  // Re-fetch the folder tree from the backend. Used after any folder change so the
  // browser / folder manager / picker all reflect the new state.
  const refreshFolders = useCallback(async () => {
    try {
      const foldersRaw = await apiFetch('/folders', {}, sessionRef.current).then(jsonOrThrow)
      setFolders(Array.isArray(foldersRaw) ? foldersRaw : [])
    } catch {
      // non-fatal — leave existing folder state
    }
  }, [])

  // Re-fetch the collection<->folder membership map. Used after a folder delete
  // (which cascades to its memberships) and after a collection's folders change.
  const refreshCollectionFoldersMap = useCallback(async () => {
    try {
      setCollectionFoldersMap(await loadCollectionFoldersMap(sessionRef.current))
    } catch {
      // non-fatal
    }
  }, [])

  // Folder writes: true on success; on failure a notice, and the tree
  // is re-read so the UI matches the server either way.
  async function folderWrite(path, options, failure) {
    try {
      const res = await apiFetch(path, options, sessionRef.current)
      if (!res.ok) throw await errorFromResponse(res)
      return res
    } catch {
      notify(`${failure} ${SAVE_FAILED}`)
      return null
    }
  }

  async function createFolder({ name, parent_tag_id }) {
    const res = await folderWrite('/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parent_tag_id: parent_tag_id ?? null }),
    }, `Couldn't create “${name}”.`)
    if (!res) return null
    const created = await res.json().catch(() => null)
    await refreshFolders()
    return created
  }

  async function handleRenameFolder(folderId, name) {
    await folderWrite(`/folders/${folderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }, "Couldn't rename the folder.")
    await refreshFolders()
  }

  async function handleDeleteFolder(folderId) {
    const res = await folderWrite(`/folders/${folderId}`, { method: 'DELETE' }, "Couldn't delete the folder.")
    // Children cascade-delete on the server, which also drops their collection memberships.
    await Promise.all([refreshFolders(), refreshCollectionFoldersMap()])
    if (res && selectedFolderId === folderId) setSelectedFolderId(null)
  }

  async function handleMoveFolder(folderId, { parent_tag_id, position }) {
    await folderWrite(`/folders/${folderId}/move`, {
      method: 'PUT',
      body: JSON.stringify({ parent_tag_id: parent_tag_id ?? null, position }),
    }, "Couldn't move the folder.")
    await refreshFolders()
  }

  async function handleReorderFolders(parent_tag_id, folderIds) {
    await folderWrite('/folders/reorder', {
      method: 'PUT',
      body: JSON.stringify({ parent_tag_id: parent_tag_id ?? null, folder_ids: folderIds }),
    }, "Couldn't save the new order.")
    await refreshFolders()
  }

  // Folder membership for a collection. Applied
  // optimistically so the folder picker feels instant; rolled back if the
  // PUT fails.
  async function handleSetCollectionFolders(collectionId, nextIds) {
    let previous
    setCollectionFoldersMap(prev => {
      previous = prev[collectionId]
      return { ...prev, [collectionId]: nextIds }
    })
    const rollback = () => {
      setCollectionFoldersMap(prev => ({ ...prev, [collectionId]: previous ?? [] }))
      notify(`Couldn't move the collection. ${SAVE_FAILED}`)
    }
    try {
      const res = await apiFetch(`/collections/${collectionId}/folders`, {
        method: 'PUT',
        body: JSON.stringify({ folder_ids: nextIds }),
      }, sessionRef.current)
      if (!res.ok) rollback()
    } catch {
      rollback()
    }
  }

  // Collections browser "+" menu: new collection lands in the current folder
  async function handleCreateCollectionInFolder(name, folderId) {
    const created = await handleCreateCollection(name)
    if (created && folderId) await handleSetCollectionFolders(created.id, [folderId])
    return created
  }

  async function handleCreateFolder(name, parentId) {
    return createFolder({ name, parent_tag_id: parentId ?? null })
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
      const name = collections.find(c => c.id === collectionId)?.name
      notify(`Couldn't add ${ids.length === 1 ? 'the album' : `${ids.length} albums`}${name ? ` to “${name}”` : ''}. ${SAVE_FAILED}`)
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
      notify(`Couldn't save the label change. ${SAVE_FAILED}`)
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
      notify(`Couldn't save the label change. ${SAVE_FAILED}`)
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
      notify(`Created “${name}”, but couldn't add its albums. ${SAVE_FAILED}`)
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
  // Back from Spotify: the callback path, or the preview proxy's error redirect.
  const isSpotifyCallback = window.location.pathname === '/auth/spotify/callback' ||
    new URLSearchParams(window.location.search).has('spotify_error')
  const hasLocalClientId = !!localStorage.getItem('spotify_client_id')
  // Onboarding check state: 'idle' | 'checking' | 'check_failed' | 'needs_onboarding' | 'reconnecting' | 'ready'
  const [connectionCheckError, setConnectionCheckError] = useState(null)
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
        if (res.status >= 500) {
          // Bummer itself is down: the connect flow wouldn't help.
          setConnectionCheckError(await errorFromResponse(res))
          setOnboardingCheckState('check_failed')
          return
        }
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
      } catch (err) {
        if (cancelled) return
        // Couldn't reach the backend at all. Don't send the user through the
        // connect flow for a network blip: offer a retry instead.
        setConnectionCheckError(err)
        setOnboardingCheckState('check_failed')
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

  // Backend says Spotify itself is down or timing out.
  const [spotifyDownUntil, setSpotifyDownUntil] = useState(0)
  useEffect(() => {
    const onDown = () => setSpotifyDownUntil(Date.now() + SPOTIFY_DOWN_BANNER_MS)
    window.addEventListener(SPOTIFY_UNAVAILABLE_EVENT, onDown)
    return () => window.removeEventListener(SPOTIFY_UNAVAILABLE_EVENT, onDown)
  }, [])
  useEffect(() => {
    if (!spotifyDownUntil) return
    const timer = setTimeout(() => setSpotifyDownUntil(0), Math.max(0, spotifyDownUntil - Date.now()))
    return () => clearTimeout(timer)
  }, [spotifyDownUntil])

  // Offline: keep the saved library on screen, then re-sync on reconnect.
  const online = useOnlineStatus()
  const wasOffline = useRef(!online)
  useEffect(() => {
    if (!online) {
      wasOffline.current = true
      return
    }
    if (wasOffline.current && hasSession && onboardingCheckState === 'ready') {
      wasOffline.current = false
      loadData()
    }
  }, [online, hasSession, onboardingCheckState, loadData])

  const rateLimitNotice = (
    <StatusBanner
      offline={!online}
      rateLimited={spotifyRateLimited}
      spotifyDown={spotifyDownUntil > 0}
    />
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

  if (onboardingCheckState === 'check_failed') {
    return (
      <ErrorState
        error={connectionCheckError}
        onRetry={() => { setConnectionCheckError(null); setOnboardingCheckState('checking') }}
        secondaryAction={{ label: 'Sign out', onClick: handleLogout }}
      />
    )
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
    <ErrorState
      error={error}
      kind={spotifyRateLimited ? 'rate_limited' : (!online ? 'offline' : undefined)}
      onRetry={loadData}
      retrying={albumsLoading}
    />
  )

  // Mobile layout
  if (isMobile) {
    const miniBarVisible = playback.track || (!playback.device && !playback.is_playing)
    return (
      <div className="app flex flex-col h-dvh">
        {rateLimitNotice}
        <header className="sticky top-0 z-[100] bg-surface border-b border-border flex items-center px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
          <h1 className="flex-1 text-base">Bummer</h1>
          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="w-11 h-11 -my-1.5 p-0 flex items-center justify-center bg-transparent border-none cursor-pointer transition-colors duration-150 text-text-dim hover:text-text"
            title="Search"
            style={{ visibility: (view === 'library' || view === 'collections') ? 'visible' : 'hidden' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
          <button
            onClick={() => setView('settings')}
            aria-label="Settings"
            className={`w-11 h-11 -my-1.5 -mr-2 p-0 flex items-center justify-center bg-transparent border-none cursor-pointer transition-colors duration-150 ${view === 'settings' ? 'text-text' : 'text-text-dim hover:text-text'}`}
            title="Settings"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </header>

        <div data-testid="mobile-content-area" className="flex-1 overflow-hidden flex flex-col" style={{ paddingBottom: miniBarVisible ? 'calc(106px + env(safe-area-inset-bottom, 0px))' : 'calc(50px + env(safe-area-inset-bottom, 0px))' }}>
          {view === 'home' && (
            <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
              <HomePage onPlay={handlePlay} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} />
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
                    emptyMessage={LIBRARY_EMPTY}
                    onFetchTracks={handleFetchTracks}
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
                    focusRequest={focusAlbumRequest}
                    onFocusRequestHandled={clearFocusAlbumRequest}
                    scrollKey="library-albums"
                  />
                ) : librarySubView === 'artists' ? (
                  <ArtistsView
                    albums={albums}
                    search=""
                    onFetchTracks={handleFetchTracks}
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
              <TabBar
                tabs={COLLECTIONS_VIEWS}
                activeTab={collectionsSubView}
                onTabChange={setCollectionsSubView}
              />
              {collectionsSubView !== 'yours' ? (
                <BuiltInBins
                  bins={builtInBins}
                  loading={collectionsSubView === 'genres' ? artistGenres === null : albumsLoading}
                  onOpen={handleEnterCollection}
                  emptyMessage={collectionsSubView === 'genres' ? 'Not enough albums to sort by genre yet.' : 'Not enough albums to sort by decade yet.'}
                />
              ) : collectionsLoading && collections.length === 0 ? (
                <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                  <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
                </div>
              ) : collectionsError && collections.length === 0 ? (
                <ErrorState error={collectionsError} onRetry={loadData} retrying={collectionsLoading} fullScreen={false} />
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
                allFolders={folders}
                selectedFolderId={selectedFolderId}
                onSelectFolder={setSelectedFolderId}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onEditFolders={handleEnterCollection}
                onOpenFolderManager={() => setView('folder-manager')}
                collectionFoldersMap={collectionFoldersMap}
              />
              )}
            </div>
          )}

          {view === 'digest' && (
            <div className="flex-1 overflow-hidden">
              <DigestView onPlay={handlePlay} session={session} />
            </div>
          )}

          {view === 'folder-manager' && (
            <div className="flex-1 overflow-hidden">
              <FolderManagerPage
                allFolders={folders}
                onCreate={createFolder}
                onRename={handleRenameFolder}
                onDelete={handleDeleteFolder}
                onMove={handleMoveFolder}
                onReorder={handleReorderFolders}
                onClose={() => setView('collections')}
              />
            </div>
          )}

          {openBin && (
            <BinPage
              bin={openBin}
              onBack={() => setView('collections')}
              onPlay={handlePlay}
              playingId={indicatorAlbumId}
              playbackPaused={!playback.is_playing}
            />
          )}

          {isInCollection && !openBin && (
            <div className="flex flex-col flex-1 overflow-hidden">
              <CollectionDetailHeader
                name={view.name}
                description={view.description ?? null}
                albumCount={collectionAlbums.length}
                onBack={() => setView('collections')}
                onDescriptionChange={(desc) => handleUpdateCollectionDescription(view.id, desc)}
                onRename={(newName) => handleRenameCollection(view.id, newName)}
                onPlay={handlePlayCollection}
                allFolders={folders}
                selectedFolderIds={collectionFoldersMap[view.id] ?? []}
                onFoldersChange={(nextIds) => handleSetCollectionFolders(view.id, nextIds)}
                onCreateFolder={handleCreateFolder}
              />
              <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
                <AlbumTable
                  albums={collectionAlbums}
                  loading={false}
                  emptyMessage={COLLECTION_EMPTY}
                  onFetchTracks={handleFetchTracks}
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
                  focusRequest={focusAlbumRequest}
                  onFocusRequestHandled={clearFocusAlbumRequest}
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
          open={nowPlayingOpen}
          onClose={() => setNowPlayingOpen(false)}
          state={playback}
          onPlay={play}
          onPause={guardedPause}
          onPrevious={guardedPrevious}
          onNext={guardedNext}
          onSetVolume={guardedSetVolume}
          onFetchTracks={handleFetchTracks}
          onPlayTrack={handlePlayTrack}
          albumSpotifyId={nowPlayingServiceId}
          albumImageUrl={nowPlayingImageUrl}
          onFetchDevices={fetchDevices}
          onTransferPlayback={transferPlayback}
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
          onSeek={guardedSeek}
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
            onPlayTrack={handlePlayTrack}
            onFetchTracks={handleFetchTracks}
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
        <Notices bottom="calc(120px + env(safe-area-inset-bottom, 0px))" />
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
            onClick={() => { setView('home'); setSearch('') }}
          >
            Home
          </button>
          <button
            className={`bg-transparent border-none text-sm cursor-pointer px-3 py-1.5 rounded transition-colors duration-150 hover:text-text hover:bg-hover${view === 'library' ? ' active text-text border-b-2 border-accent' : ' text-text-dim'}`}
            onClick={() => { setView('library'); setSearch('') }}
          >
            <span className={(albumsLoading || syncing) ? 'animate-pulse' : undefined}>Library</span>
          </button>
          {view === 'library' && (
            <LibraryViewToggle
              activeView={librarySubView}
              onViewChange={setLibrarySubView}
              albumCount={albums.length}
              artistCount={artistCount}
              labelCount={labelCount}
            />
          )}
          <button
            className={`bg-transparent border-none text-sm cursor-pointer px-3 py-1.5 rounded transition-colors duration-150 hover:text-text hover:bg-hover${view === 'collections' || isInCollection ? ' active text-text border-b-2 border-accent' : ' text-text-dim'}`}
            onClick={() => { setView('collections'); setSearch('') }}
          >
            <span className={collectionsLoading ? 'animate-pulse' : undefined}>Collections</span>
          </button>
          {view === 'collections' && (
            <CollectionsViewToggle activeView={collectionsSubView} onViewChange={setCollectionsSubView} />
          )}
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
          onClick={() => { setView('digest'); setSearch('') }}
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
          onClick={() => setView('settings')}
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

      <div className="flex-1 overflow-hidden flex flex-col">
        {view === 'home' && (
          <div className="flex-1 overflow-y-auto pb-20">
            <HomePage onPlay={handlePlay} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} />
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
                emptyMessage={albums.length === 0 ? LIBRARY_EMPTY : `No albums match “${search}”.`}
                onFetchTracks={handleFetchTracks}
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
                focusRequest={focusAlbumRequest}
                onFocusRequestHandled={clearFocusAlbumRequest}
                scrollKey="library-albums"
                filterKey={search}
              />
            ) : librarySubView === 'artists' ? (
              <ArtistsView
                albums={albums}
                search={search}
                onFetchTracks={handleFetchTracks}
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
            {collectionsSubView !== 'yours' ? (
              <BuiltInBins
                bins={searchBins(builtInBins)}
                loading={collectionsSubView === 'genres' ? artistGenres === null : albumsLoading}
                onOpen={handleEnterCollection}
                emptyMessage={search ? `Nothing matches “${search}”.` : collectionsSubView === 'genres' ? 'Not enough albums to sort by genre yet.' : 'Not enough albums to sort by decade yet.'}
              />
            ) : collectionsLoading && collections.length === 0 ? (
              <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
                <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
              </div>
            ) : collectionsError && collections.length === 0 ? (
              <ErrorState error={collectionsError} onRetry={loadData} retrying={collectionsLoading} fullScreen={false} />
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
              allFolders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onEditFolders={handleEnterCollection}
              onOpenFolderManager={() => setView('folder-manager')}
              collectionFoldersMap={collectionFoldersMap}
            />
            )}
          </div>
        )}

        {view === 'digest' && (
          <div className="flex-1 overflow-y-auto pb-20">
            <DigestView onPlay={handlePlay} session={session} />
          </div>
        )}

        {view === 'folder-manager' && (
          <div className="flex-1 overflow-hidden">
            <FolderManagerPage
              allFolders={folders}
              onCreate={createFolder}
              onRename={handleRenameFolder}
              onDelete={handleDeleteFolder}
              onMove={handleMoveFolder}
              onReorder={handleReorderFolders}
              onClose={() => setView('collections')}
            />
          </div>
        )}

        {openBin && (
          <BinPage
            bin={openBin}
            onBack={() => setView('collections')}
            onPlay={handlePlay}
            playingId={indicatorAlbumId}
            playbackPaused={!playback.is_playing}
          />
        )}

        {isInCollection && !openBin && (
          <div className="flex flex-col flex-1 overflow-hidden">
            <CollectionDetailHeader
              name={view.name}
              description={view.description ?? null}
              albumCount={filterAlbums(collectionAlbums, search).length}
              onBack={() => setView('collections')}
              onDescriptionChange={(desc) => handleUpdateCollectionDescription(view.id, desc)}
              onRename={(newName) => handleRenameCollection(view.id, newName)}
              onPlay={handlePlayCollection}
              allFolders={folders}
              selectedFolderIds={collectionFoldersMap[view.id] ?? []}
              onFoldersChange={(nextIds) => handleSetCollectionFolders(view.id, nextIds)}
              onCreateFolder={handleCreateFolder}
            />
            <div className="flex-1 overflow-y-auto pb-20">
              <AlbumTable
                albums={filterAlbums(collectionAlbums, search)}
                loading={false}
                emptyMessage={collectionAlbums.length === 0 ? COLLECTION_EMPTY : `No albums match “${search}”.`}
                onFetchTracks={handleFetchTracks}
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
                focusRequest={focusAlbumRequest}
                onFocusRequestHandled={clearFocusAlbumRequest}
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
        onPause={guardedPause}
        onPrevious={guardedPrevious}
        onNext={guardedNext}
        onSetVolume={guardedSetVolume}
        onSeek={guardedSeek}
        paneOpen={paneOpen}
        onTogglePane={() => setPaneOpen(p => !p)}
        albumImageUrl={nowPlayingImageUrl}
        message={playbackMessage}
        nowPlayingServiceId={nowPlayingServiceId}
        onFocusAlbum={handleFocusAlbum}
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
      <Notices bottom="88px" />
    </div>
  )
}
