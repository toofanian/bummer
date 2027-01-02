import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

// Normalize artist entries to plain strings. Backend may send either
// "Artist Name" or {"name": "Artist Name", "id": "..."} depending on
// cache state. This ensures the frontend always sees strings.
// The album page's Back link is named after the screen it returns to.
const VIEW_LABELS = { home: 'Home', library: 'Library', digest: 'Digest' }
function albumBackLabel(view) {
  return VIEW_LABELS[view] || 'Back'
}

// Back is named after the screen it returns to (#336): the last one left, or
// the tab the page was opened over when there is none.
function backLabelFor(entry, fallback) {
  if (!entry) return fallback
  if (entry.detailsAlbumId) return 'Album'
  if (entry.view === 'library' && entry.libraryPage) return entry.libraryPage.kind.endsWith('artist') ? 'Artist' : 'Label'
  return albumBackLabel(entry.view)
}

function flattenArtists(albums) {
  return albums.map(a => ({
    ...a,
    artists: (a.artists || []).map(art => typeof art === 'string' ? art : art.name),
  }))
}

import PlaybackBar from './components/PlaybackBar'
import { syncLibrary, QUIET_RETRY_DELAYS_MS, SYNC_FINGERPRINT_KEY } from './librarySync'
import { cachedTracks, peekTracks } from './trackCache'
import { skipGuess } from './lib/skipGuess'
import { configureUsage, recordOpen, recordSync, recordView, setUsageSession } from './lib/usage'
import {
  ArtistPage,
  LabelPage,
  FolderManagerPage,
  DigestView,
  SettingsPage,
  OnboardingWizard,
  SignupScreen,
  FullScreenNowPlaying,
  NowPlayingPane,
  prefetchViews,
} from './lazyViews'
import { usePlayback } from './usePlayback'
import DevicePicker from './components/DevicePicker'
import Spinner from './components/ui/Spinner'
import HomePage from './components/HomePage'
import BottomTabBar from './components/BottomTabBar'
import { TabStack, TabPane } from './components/TabPanes'
import SideRail from './components/SideRail'
import MiniPlaybackBar from './components/MiniPlaybackBar'
import AlbumPage from './components/AlbumPage'
import { findNowPlayingAlbum } from './lib/nowPlaying'
import { groupByLabel, normalizeLabel, splitLabels } from './lib/labels'
import { groupByArtist } from './lib/artists'
import { useIsMobile } from './hooks/useIsMobile'
import { useAuth } from './hooks/useAuth'
import { useSpotifyAuth } from './hooks/useSpotifyAuth'
import { useCollectionMembership } from './hooks/useCollectionMembership'
import LibraryView from './components/library/LibraryView'
import { planTreeDrop, applyFolderPlan, applyTagOrder } from './lib/tagTreeDrop'
import { buildTagTree } from './lib/tagTree'
import { asPicks, builtInFilters, filedUnder } from './lib/libraryFilter'
import TagPicker from './components/library/TagPicker'
import AlbumContextMenu from './components/library/AlbumContextMenu'
import AddToSpotifySheet from './components/AddToSpotifySheet'
import { copyAlbumLink } from './lib/albumLink'
import { RotationChooser } from './components/library/RotationMenu'
import { rectOf } from './lib/rect'
import { apiFetch, spotifyRateLimitedUntil as rateLimitedUntilMs, SPOTIFY_REAUTH_EVENT, SPOTIFY_RATE_LIMITED_EVENT, SPOTIFY_UNAVAILABLE_EVENT, NO_SERVICE_EVENT } from './api'
import { ApiError, errorFromResponse, errorKind, jsonOrThrow } from './errors'
import { notify } from './notices'
import { useSavedAlbums, mergeSaved } from './hooks/useSavedAlbums'
import Notices from './components/Notices'
import StatusBanner from './components/StatusBanner'
import ErrorState from './components/ErrorState'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { useStableCallback } from './hooks/useStableCallback'
import { useLabelLogos } from './hooks/useLabelLogos'
import { useRotation } from './hooks/useRotation'
import { useNavStack } from './hooks/useNavStack'
import useEdgeSwipeBack from './hooks/useEdgeSwipeBack'
import { captureGhost, mountGhost } from './lib/screenGhost'
import { scrollToTop } from './lib/scrollToTop'
import PageBar from './components/PageBar'
import Tour from './tour/Tour'
import { demoActive, demoMenuAvailable } from './demo/install'
import { useDemoMenu } from './demo/secretMenu'
import DemoMenu from './demo/DemoMenu'
import { tourSteps } from './tour/tourSteps'
import { useHistorySync } from './useHistorySync'
import { clearTourPending, markTourAfterConnect, markTourSeen, pendingTour, tourRequestedInUrl, tourSeen } from './tour/tourState'
import { createCatalog, libraryIndex } from './lib/catalog'
import { createPrimarySearch } from './lib/primarySearch'
import { isMbKey, mbidFromKey, musicbrainz, spotifyIdFromLinks } from './lib/musicbrainz'
import { CatalogProvider } from './components/catalog/CatalogContext'
import SpotifyGroupPage from './components/catalog/SpotifyGroupPage'
import { createIdleWriter } from './lib/idleWrite'
const CACHE_KEY = 'bsi_albums_cache'
// How long the "Spotify isn't responding" banner stays up after the last
// spotify_unavailable answer. Playback polling re-arms it while Spotify is down.
const SPOTIFY_DOWN_BANNER_MS = 30_000
const SAVE_FAILED = 'Try again in a moment.'

const CONTROL_FAILED = "Couldn't reach Spotify. Try again."
const EMPTY_OBJECT = {}
const EMPTY_LINKS = []
// The album Play was pressed on before connecting a service (#397): opened
// again when the app comes back from the setup.
const CONNECT_RETURN_KEY = 'bummer_connect_return' 
// Set when Spotify was just connected (#397): once the app opens again, it
// asks once whether to add the albums saved without it to Spotify too.
const OFFER_SPOTIFY_ADD_KEY = 'bummer_offer_spotify_add'

const twoDigits = n => String(n).padStart(2, '0')
const formatTrackDuration = ms => (ms == null ? '' : `${Math.floor(ms / 60000)}:${twoDigits(Math.floor(ms / 1000) % 60)}`)

// A catalogue album's track list (#397), shaped like /library/albums/{id}/tracks.
async function catalogTracks(key) {
  const { tracks } = await musicbrainz.getAlbum(mbidFromKey(key))
  return tracks.map(t => ({ ...t, duration: formatTrackDuration(t.duration_ms) }))
}

// The Spotify album id MusicBrainz links a catalogue album to, or null.
async function linkedSpotifyId(key) {
  try {
    const { links } = await musicbrainz.getAlbum(mbidFromKey(key))
    return spotifyIdFromLinks(links)
  } catch { return null }
}

async function loadCollectionFoldersMap(session) {
  const res = await apiFetch('/collection-folders', {}, session)
  if (!res.ok) throw new Error('collection-folders failed')
  const data = await res.json()
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
}

export default function App() {
  const [view, setView] = useState('home') // 'home' | 'library' | 'digest' | 'settings' | 'folder-manager'
  // The synced (Spotify) library; `albums` below adds the albums saved from
  // the catalogue (#397).
  const [syncedAlbums, setAlbums] = useState([])
  const [collections, setCollections] = useState([])
  // Folders that hold tags (the Library filter tree).
  const [folders, setFolders] = useState([])
  // Map of collectionId -> folderId[] (folder membership), from GET /collection-folders.
  const [collectionFoldersMap, setCollectionFoldersMap] = useState({})
  const [listenCounts, setListenCounts] = useState({})
  const [labelAliases, setLabelAliases] = useState({})
  // Cached label logos from /startup (#425); undefined until it answers.
  const [labelLogoSeed, setLabelLogoSeed] = useState(undefined)
  // Seeded labels due a new lookup (#444), looked up quietly.
  const [labelLogoRefresh, setLabelLogoRefresh] = useState(null)
  // albumCollectionMap: { [service_id]: string[] } — IDs of collections the album belongs to
  const {
    albumCollectionMap,
    setAlbumCollectionMap,
    addAlbumsToCollection,
    removeAlbumFromCollection,
    deleteCollection: removeCollectionFromMap,
  } = useCollectionMembership({})
  const [albumsLoading, setAlbumsLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  // A library sync with Spotify finished this session (#397).
  const [librarySynced, setLibrarySynced] = useState(false)
  const [error, setError] = useState(null)
  const [collectionsError, setCollectionsError] = useState(null)
  const [search, setSearch] = useState('')
  const [librarySubView, setLibrarySubView] = useState(() => {
    try {
      const stored = localStorage.getItem('library_view')
      return stored === 'artists' || stored === 'labels' ? stored : 'albums'
    } catch { return 'albums' }
  }) // 'albums' | 'artists' | 'labels'
  useEffect(() => {
    try { localStorage.setItem('library_view', librarySubView) } catch { /* storage unavailable */ }
  }, [librarySubView])
  // An artist or label page opened from the Library (#263):
  // null | { kind: 'artist' | 'label', key }
  const [libraryPage, setLibraryPage] = useState(null)
  // The Library filter lasts for the session (across screens), not across
  // reloads: the Library always opens on All albums.
  const [libraryFilter, setLibraryFilter] = useState(null)
  // Artist name -> Spotify genres, for the Genres filter. null until loaded.
  const [artistGenres, setArtistGenres] = useState(null)
  const [playingId, setPlayingId] = useState(null)
  const [paneOpen, setPaneOpen] = useState(false)

  const [playbackMessage, setPlaybackMessage] = useState(null)
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false)
  // Swipe up on the mini player raises the Now Playing sheet with the finger
  // (#344). Open in the same frame as the hand-back, so the sheet carries on
  // up from where it was let go instead of dropping first.
  const nowPlayingSheetRef = useRef(null)
  const expandDrag = useCallback(top => nowPlayingSheetRef.current?.peek(top), [])
  const expandEnd = useCallback(open => {
    if (open) flushSync(() => setNowPlayingOpen(true))
    nowPlayingSheetRef.current?.peek(null)
  }, [])
  const { session, loading: authLoading, logout } = useAuth()
  const spotifyAuth = useSpotifyAuth()

  async function handleLogout() {
    spotifyAuth.logout()
    await logout()
  }
  const sessionRef = useRef(session)
  sessionRef.current = session
  // App health stats (#508): sent with this session, only once /startup says
  // collection is on.
  useEffect(() => { setUsageSession(session) }, [session])
  useEffect(() => { recordOpen() }, [])
  const savedApiFetch = useCallback((path, options) => apiFetch(path, options, sessionRef.current), [])
  // A save that went to Spotify, or a removal, changes the synced library:
  // kept on this device too, so the next open doesn't show the old list.
  // Stored once the app is idle, not in the middle of the tap (#496): with a
  // big library that write froze scrolling on the phone. Written at once if
  // the app is hidden or closed first.
  const syncedAlbumsRef = useRef(syncedAlbums)
  syncedAlbumsRef.current = syncedAlbums
  const [cacheWriter] = useState(() => createIdleWriter(CACHE_KEY))
  useEffect(() => {
    const onHide = () => { if (document.visibilityState !== 'visible') cacheWriter.flush() }
    window.addEventListener('pagehide', cacheWriter.flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', cacheWriter.flush)
      document.removeEventListener('visibilitychange', onHide)
      cacheWriter.flush()
    }
  }, [cacheWriter])
  // Signed out: the library is cleared from this device, so a write still
  // waiting must not put it back.
  useEffect(() => { if (!session) cacheWriter.cancel() }, [session, cacheWriter])
  const updateSyncedAlbums = useCallback(fn => setAlbums(prev => {
    const next = fn(prev)
    if (next !== prev) {
      cacheWriter.write(() => {
        const albums = syncedAlbumsRef.current
        return { albums, total: albums.length, cachedAt: new Date().toISOString() }
      })
    }
    return next
  }), [cacheWriter])
  // A saved album that became its synced copy (#397): its tags and rotation
  // follow it on screen (the server has moved them already).
  const moveRotationRef = useRef(null)
  const moveAlbumMeta = useCallback((fromId, toId) => {
    setAlbumCollectionMap(prev => {
      if (!prev[fromId]) return prev
      const next = { ...prev }
      next[toId] = [...new Set([...(next[toId] ?? []), ...next[fromId]])]
      delete next[fromId]
      return next
    })
    moveRotationRef.current?.(fromId, toId)
  }, [setAlbumCollectionMap])
  const { savedAlbums, setSavedAlbums, saveAlbum, removeAlbum, addSavedToSpotify } = useSavedAlbums({
    apiFetch: savedApiFetch, notify, synced: syncedAlbums, setSynced: updateSyncedAlbums, onMoved: moveAlbumMeta,
  })
  const albums = useMemo(() => mergeSaved(syncedAlbums, savedAlbums), [syncedAlbums, savedAlbums])
  const savedAlbumsRef = useRef(savedAlbums)
  useEffect(() => { savedAlbumsRef.current = savedAlbums }, [savedAlbums])
  const albumsRef = useRef(albums)
  albumsRef.current = albums
  // A streaming service connected (#397). None is a normal state: playback
  // and Spotify calls stop, and the player invites connecting one.
  const [serviceConnected, setServiceConnected] = useState(() =>
    !!localStorage.getItem('spotify_client_id') || localStorage.getItem('music_service_type') === 'apple_music')
  const serviceConnectedRef = useRef(serviceConnected)
  serviceConnectedRef.current = serviceConnected
  // The Spotify setup opened from the app (Play, the player): Cancel returns.
  const [connecting, setConnecting] = useState(false)
  const startConnect = useCallback((albumId = null) => {
    try {
      if (albumId) sessionStorage.setItem(CONNECT_RETURN_KEY, albumId)
      else sessionStorage.removeItem(CONNECT_RETURN_KEY)
    } catch { /* storage blocked */ }
    setConnecting(true)
  }, [])
  const connectFromSettings = useCallback(() => startConnect(), [startConnect])
  // Settings → Streaming service → Disconnect (#433): the backend forgets the
  // Spotify tokens; the library, tags and rotation stay. The app reopens with
  // no service connected.
  const disconnectService = useCallback(async () => {
    const res = await apiFetch('/auth/spotify-token', { method: 'DELETE' }, sessionRef.current)
    if (!res.ok) {
      notify("Couldn't disconnect Spotify. Try again.", { key: 'disconnect' })
      return
    }
    for (const key of ['spotify_client_id', 'spotify_access_token', 'spotify_expires_at', 'spotify_pending_client_id', 'music_service_type', SYNC_FINGERPRINT_KEY]) {
      try { localStorage.removeItem(key) } catch { /* storage blocked */ }
    }
    window.location.reload()
  }, [])
  const { state: playback, play, playTrack, pause, previousTrack, nextTrack, setVolume, fetchDevices, seek, transferPlayback } = usePlayback(serviceConnected ? session : null)
  const [pendingPlayIntent, setPendingPlayIntent] = useState(null)
  // Shape: null | { type: 'album'|'track', contextUri?, trackUri?, albumId? }
  const [devicePickerOpen, setDevicePickerOpen] = useState(false)
  // Phone: the device sheet stays mounted after it is closed (by a pick) until
  // it has slid out of sight, then its onClose unmounts it (#332).
  const devicePickerShown = devicePickerOpen || !!pendingPlayIntent
  const [devicePickerMounted, setDevicePickerMounted] = useState(false)
  if (devicePickerShown && !devicePickerMounted) setDevicePickerMounted(true)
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
  // Per-album tag picker (#263): { album, anchorEl } | null
  const [tagPicker, setTagPicker] = useState(null)
  // First-time walkthrough (#355): after the setup wizard, from Settings, or
  // from ?tour=1 (dropped from the address once read).
  const [tourOpen, setTourOpen] = useState(() => {
    if (!tourRequestedInUrl()) return false
    const url = new URL(window.location.href)
    url.searchParams.delete('tour')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    return true
  })
  // Long-press menu on an album tile (#348): { album, el }, and the
  // rotation picker it can open: { album, anchor }.
  const [albumMenu, setAlbumMenu] = useState(null)
  const [menuRotation, setMenuRotation] = useState(null)
  const [artistImages, setArtistImages] = useState({})
  const nowPlayingAlbum = useMemo(
    () => findNowPlayingAlbum(albums, playback),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [albums, playback.track?.album_service_id, playback.track?.album, playback.context_uri],
  )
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
  if (playingId === null && nowPlayingServiceId && playback.is_playing) {
    setPlayingId(nowPlayingServiceId)
  }

  // loadData runs by itself on open and when the device is back online, and
  // when the user asks (a Try again or Retry button). Only a refresh the user
  // asked for reports a failure; the automatic one keeps the saved library,
  // retries quietly a few times and otherwise says nothing (#327).
  const quietRetry = useRef({ attempt: 0, timer: null })
  useEffect(() => () => clearTimeout(quietRetry.current.timer), [])
  const loadData = useCallback(async ({ userInitiated = false, retryAttempt = 0 } = {}) => {
    clearTimeout(quietRetry.current.timer)
    quietRetry.current.attempt = retryAttempt
    const background = !userInitiated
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

    // Everything the app needs on open comes in one request (#317): the
    // cached library, tags and their album index, folders, folder
    // memberships, label aliases and listen counts. A part the server
    // couldn't read comes back null and is handled like that request failing
    // used to be: the library is an error, the tags show their error state,
    // and the rest keep what they have.
    const objectOrNull = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)

    try {
      let startupError = null
      // The app's copy of the library came from the server at this sync:
      // when it's still current, /startup leaves the album list out (#532).
      const since = !isColdStart && typeof cached?.syncedAt === 'string' ? cached.syncedAt : null
      const startupPath = since ? `/startup?library_since=${encodeURIComponent(since)}` : '/startup'
      const startup = await apiFetch(startupPath, { background }, sessionRef.current).then(jsonOrThrow).catch(err => {
        startupError = err
        return {}
      })

      if (startup.usage) configureUsage(startup.usage)
      setLabelLogoSeed(prev => objectOrNull(startup.label_logos) ?? prev ?? {})
      const noService = Array.isArray(startup.services) && startup.services.length === 0
      if (Array.isArray(startup.services)) setServiceConnected(!noService)
      if (Array.isArray(startup.saved_albums)) setSavedAlbums(startup.saved_albums)
      if (Array.isArray(startup.label_logos_stale)) setLabelLogoRefresh(startup.label_logos_stale)
      if (Array.isArray(startup.folders)) setFolders(startup.folders)
      const aliases = objectOrNull(startup.label_aliases)
      if (aliases) setLabelAliases(aliases)
      const collectionFolders = objectOrNull(startup.collection_folders)
      if (collectionFolders) setCollectionFoldersMap(collectionFolders)
      const counts = objectOrNull(startup.listen_counts)
      if (counts) setListenCounts(counts)
      if (Array.isArray(startup.collections)) {
        setCollections(startup.collections)
        setCollectionsError(null)
        // Every tag's album ids: builds albumCollectionMap. On failure the
        // album -> tags map keeps what it had.
        const index = objectOrNull(startup.album_index)
        if (index) {
          const map = {}
          Object.entries(index).forEach(([colId, entry]) => {
            ;(entry.album_ids ?? []).forEach(sid => {
              if (!map[sid]) map[sid] = []
              map[sid].push(colId)
            })
          })
          setAlbumCollectionMap(map)
        }
      } else {
        // Keep any existing tags. With nothing to show, the tag list shows an
        // error state rather than "No tags yet".
        setCollectionsError(startupError ?? new Error('Tags failed to load'))
      }

      if (startupError) throw startupError
      // The server couldn't read the saved library: a server error.
      if (!startup.library) throw new ApiError({ status: 500 })
      const unchanged = startup.library.unchanged === true && since !== null
      const serverAlbums = unchanged ? cached.albums : (startup.library.albums ?? [])

      if (unchanged) {
        // The copy on screen is the server's copy (#532): nothing to do.
      } else if (serverAlbums.length > 0) {
        setAlbums(flattenArtists(serverAlbums))
        setAlbumsLoading(false)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            albums: serverAlbums,
            total: serverAlbums.length,
            cachedAt: new Date().toISOString(),
            syncedAt: startup.library.last_synced ?? null,
          }))
        } catch { /* storage full or unavailable */ }
      }

      // 3. Sync with Spotify. Skipped after one request when the library is
      // unchanged since the last full sync on this device (#232), and with
      // no streaming service connected (#397).
      if (noService || !serviceConnectedRef.current) return
      setSyncing(true)
      const syncStarted = Date.now()
      const { albums: syncedAlbums, joined, lastSynced } = await syncLibrary(
        (path, options) => apiFetch(path, { ...options, background }, sessionRef.current),
        { userId: sessionRef.current?.user?.id ?? null, hasServerCache: serverAlbums.length > 0 },
      ).catch(err => {
        recordSync({ ok: false, ms: Date.now() - syncStarted, count: serverAlbums.length })
        throw err
      })
      recordSync({ ok: true, ms: Date.now() - syncStarted, count: syncedAlbums?.length ?? serverAlbums.length })
      // Saved albums found in the Spotify library joined it (#397): one copy.
      if (joined?.length) {
        const gone = new Set(joined.map(j => j.key))
        setSavedAlbums(list => list.filter(a => !gone.has(a.service_id)))
        for (const j of joined) moveAlbumMeta(j.key, j.album_id)
      }
      const freshAlbums = syncedAlbums ? flattenArtists(syncedAlbums) : []
      if (freshAlbums.length > 0) {
        setAlbums(freshAlbums)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            albums: freshAlbums,
            total: freshAlbums.length,
            cachedAt: new Date().toISOString(),
            syncedAt: lastSynced ?? null,
          }))
        } catch { /* storage full or unavailable */ }
      }
      setSyncing(false)
      setLibrarySynced(true)
    } catch (err) {
      // If we had cached data, keep it visible and swallow the error — a
      // failed background sync shouldn't wipe a warm UI. On cold start the
      // user has nothing to show, so surface the error so they can retry.
      if (isColdStart) {
        setError(err)
      } else if (userInitiated) {
        console.warn('Library refresh failed, keeping cached library:', err)
        // Offline, rate limiting and Spotify outages have their own banner;
        // anything else gets a notice so the stale library isn't a mystery.
        const kind = errorKind(err)
        if (!['offline', 'rate_limited', 'spotify_down', 'reauth'].includes(kind)) {
          notify("Couldn't refresh your library. Showing your saved copy.", {
            key: 'sync-failed',
            action: { label: 'Retry', onClick: () => loadDataRef.current?.({ userInitiated: true }) },
            durationMs: 8000,
          })
        }
      } else {
        console.warn('Background sync failed, keeping cached library:', err)
        // Offline: the reconnect handler refreshes once the network is back.
        // Rate limited: not before Spotify's backoff ends.
        const delay = QUIET_RETRY_DELAYS_MS[retryAttempt]
        if (delay !== undefined && errorKind(err) !== 'offline') {
          quietRetry.current.timer = setTimeout(
            () => loadDataRef.current?.({ retryAttempt: retryAttempt + 1 }),
            Math.max(delay, rateLimitedUntilMs() - Date.now()),
          )
        }
      }
    } finally {
      setAlbumsLoading(false)
      setSyncing(false)
    }
  }, [setAlbumCollectionMap, setSavedAlbums, moveAlbumMeta])
  const loadDataRef = useRef(loadData)
  loadDataRef.current = loadData
  const retryLoadData = useCallback(() => loadData({ userInitiated: true }), [loadData])

  const hasSession = !!session

  // Fetch artist images once the library is loaded, ahead of the Artists and
  // Labels tabs (label rows show artists) and artist pages, so their first
  // open shows the photos instead of letters that then swap (#295). The
  // backend caches them; this is one request per session.
  const artistImagesFetched = useRef(false)
  useEffect(() => {
    if (serviceConnected && albums.length > 0 && !artistImagesFetched.current) {
      artistImagesFetched.current = true
      apiFetch('/library/artist-images', { background: true }, sessionRef.current)
        .then(jsonOrThrow)
        .then(data => setArtistImages(data.artist_images || {}))
        .catch(() => { artistImagesFetched.current = false })
    }
  }, [albums.length, serviceConnected])

  // Real label logos (#277) for the Labels tab and label pages: the backend
  // looks labels up a few at a time, so the hook asks until all are answered.
  const fetchLabelLogos = useCallback(labels => apiFetch('/library/label-logos', {
    method: 'POST',
    body: JSON.stringify({ labels }),
    timeoutMs: 58_000,
    background: true,
  }, sessionRef.current).then(jsonOrThrow), [])
  // The cached ones come with /startup, so they show at once on every open
  // (#425); the hook waits for it and asks only for the rest.
  const labelLogos = useLabelLogos({
    enabled: view === 'library' && albums.length > 0 && labelLogoSeed !== undefined
      && (librarySubView === 'labels' || libraryPage?.kind === 'label'),
    albums,
    aliases: labelAliases,
    seed: labelLogoSeed,
    refresh: labelLogoRefresh,
    fetchLogos: fetchLabelLogos,
  })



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
    try {
      const res = await apiFetch(`/collections/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      }, sessionRef.current)
      if (!res.ok) throw new Error('Failed to rename collection')
    } catch {
      setCollections(prev)
      notify(`Couldn't rename the tag. ${SAVE_FAILED}`)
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
      notify(`Couldn't delete “${removedCollection?.name ?? 'that tag'}”. ${SAVE_FAILED}`)
    }
  }

  // Track lists are cached for the session (#232). Never throws: on failure
  // the caller gets null (and the user a notice), so a track list spinner
  // can't spin forever.
  const handleFetchTracks = useCallback(async (albumId) => {
    try {
      return (await cachedTracks(albumId, async (id) => {
        // Catalogue albums (#397): the track list comes from MusicBrainz.
        if (isMbKey(id)) return catalogTracks(id)
        const data = await apiFetch(`/library/albums/${id}/tracks`, {}, sessionRef.current).then(jsonOrThrow)
        return data.tracks ?? []
      })) ?? []
    } catch {
      notify("Couldn't load the track list. Try again.", { key: 'tracks-failed' })
      return null
    }
  }, [])

  // Album page (#208). Clicking an album anywhere opens it over the current
  // view; Back returns to that view as it was. Library-cache fields render at
  // once; tracks and play stats load when the page opens.
  const [detailsAlbumId, setDetailsAlbumId] = useState(null)
  // Fetch artist genres (for the Genres filter, and the album page's Genre
  // row, #498) when the Library or an album page opens, and
  // again when the library grows (new artists are looked up and cached
  // server-side).
  const artistGenresFetchedFor = useRef(null)
  useEffect(() => {
    if ((view !== 'library' && !detailsAlbumId) || albums.length === 0) return
    if (!serviceConnected) return
    if (artistGenresFetchedFor.current === albums.length) return
    artistGenresFetchedFor.current = albums.length
    apiFetch('/library/artist-genres', { background: true }, sessionRef.current)
      .then(jsonOrThrow)
      .then(data => setArtistGenres(data.artist_genres || {}))
      .catch(() => {
        artistGenresFetchedFor.current = null
        setArtistGenres(prev => prev ?? {})
      })
  }, [view, detailsAlbumId, albums.length, serviceConnected])
  // The Library filter's genres and decades, so the album page can name the
  // ones it files an album under (#498).
  const builtInForAlbumPage = useMemo(
    () => (detailsAlbumId ? builtInFilters(albums, artistGenres ?? EMPTY_OBJECT) : null),
    [detailsAlbumId, albums, artistGenres],
  )
  // Album object from the caller, used when the album is not in the library
  // cache (e.g. a Home "Related" tile).
  const [detailsFallback, setDetailsFallback] = useState(null)
  const [detailsTracks, setDetailsTracks] = useState(null)
  const [detailsStats, setDetailsStats] = useState(null)
  const closeAlbum = useCallback(() => setDetailsAlbumId(null), [])

  // Changing view resets what belonged to the old one. Adjusted during render
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes);
  // null makes it run on the first render too.
  const [resetForView, setResetForView] = useState(null)

  // The trail of screens Back returns through (#336): album -> artist ->
  // album -> label, then Back, Back, Back. Switching tabs drops it.
  // The phone's content area (album page over the tab screens), for the back
  // swipe from the left edge (#342).
  const contentRef = useRef(null)
  const nav = useNavStack({
    snapshot: () => ({ view, librarySubView, libraryPage, detailsAlbumId, detailsFallback, libraryFilter, search }),
    // A picture of the screen being left, shown under the swipe.
    capture: () => (isMobile ? captureGhost(contentRef.current) : null),
    restore: s => {
      // The screen comes back whole, so the view-change reset below must not
      // run on it.
      setResetForView(s.view)
      setView(s.view)
      setTagPicker(null)
      setNowPlayingOpen(false)
      setLibrarySubView(s.librarySubView)
      setLibraryPage(s.libraryPage)
      setLibraryFilter(s.libraryFilter)
      setSearch(s.search)
      setDetailsFallback(s.detailsFallback)
      setDetailsAlbumId(s.detailsAlbumId)
    },
  })
  const navPush = nav.push
  const navBack = nav.back
  const navTop = nav.top
  const edgeSwipe = useEdgeSwipeBack({
    enabled: isMobile && !!navTop,
    onBack: navBack,
    underlay: () => (navTop?.ghost && contentRef.current ? mountGhost(navTop.ghost, contentRef.current) : null),
  })
  const edgeSwipeRef = edgeSwipe.ref
  const animateIn = edgeSwipe.animateIn
  const animateBack = edgeSwipe.animateBack
  const setContentEl = useCallback(el => { contentRef.current = el; edgeSwipeRef(el) }, [edgeSwipeRef])
  // On the phone a page that has a Back slides in from the right as it opens,
  // over the screen it came from (#342).
  const navDepth = nav.depth
  const prevNavDepth = useRef(navDepth)
  useLayoutEffect(() => {
    const opened = navDepth > prevNavDepth.current
    prevNavDepth.current = navDepth
    if (opened && isMobile) animateIn()
  }, [navDepth, isMobile, animateIn])
  // Back: on the phone the page slides out to the right first.
  const goBack = useCallback(() => (isMobile && animateBack()) || navBack(), [isMobile, animateBack, navBack])
  const navClear = nav.clear
  const detailsAlbumIdRef = useRef(detailsAlbumId)
  detailsAlbumIdRef.current = detailsAlbumId
  const openAlbum = useCallback((albumId, album = null) => {
    setNowPlayingOpen(false)
    if (albumId === detailsAlbumIdRef.current) return
    navPush()
    setDetailsFallback(album)
    setDetailsAlbumId(albumId)
  }, [navPush])
  const albumBack = useCallback(() => { if (!goBack()) setDetailsAlbumId(null) }, [goBack])
  if (view !== resetForView) {
    setResetForView(view)
    // The tag picker belongs to the screen it was opened on.
    setTagPicker(null)
    // Navigating to another view (tab, artist, collection) leaves the album page.
    setDetailsAlbumId(null)
    // The Library opens on Albums again after leaving it.
    if (view !== 'library') {
      setLibraryPage(null)
      setLibrarySubView('albums')
    }
  }

  // Album rotation levels (#312), set by hand: loaded once the Library or an
  // album page is open, or Digest, which marks changed albums by it (#469);
  // a change shows at once and is put back if it fails.
  const fetchRotation = useCallback(() => apiFetch('/metadata/all', {}, sessionRef.current).then(jsonOrThrow), [])
  const saveRotation = useCallback(async (albumId, level) => {
    const res = level
      ? await apiFetch(`/metadata/${albumId}/rotation`, { method: 'PUT', body: JSON.stringify({ rotation: level }) }, sessionRef.current)
      : await apiFetch(`/metadata/${albumId}/rotation`, { method: 'DELETE' }, sessionRef.current)
    if (!res.ok) throw await errorFromResponse(res)
  }, [])
  const { rotationMap, setRotation, moveRotation } = useRotation({
    enabled: albums.length > 0 && (view === 'library' || view === 'digest' || !!detailsAlbumId || !!albumMenu),
    fetchAll: fetchRotation,
    save: saveRotation,
  })

  useEffect(() => { moveRotationRef.current = moveRotation }, [moveRotation])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the previous album before fetching the new one
    setDetailsTracks(null)
    setDetailsStats(null)
    if (!detailsAlbumId) return
    let cancelled = false
    handleFetchTracks(detailsAlbumId)
      .then(tracks => { if (!cancelled) setDetailsTracks(tracks || []) })
      .catch(() => { if (!cancelled) setDetailsTracks([]) })
    apiFetch(`/library/albums/${detailsAlbumId}/stats`, { background: true }, sessionRef.current)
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

  // Album plays are counted from Spotify's listening history, not on Play
  // (#419): refresh the counts when the sync logged any.
  const refreshListenCounts = useCallback(() => {
    apiFetch('/library/listen-counts', { background: true }, sessionRef.current)
      .then(jsonOrThrow)
      .then(data => { if (data?.counts) setListenCounts(data.counts) })
      .catch(() => {})
  }, [])
  useHistorySync({ session: serviceType === 'spotify' && serviceConnected ? session : null, trackId: playback.track?.service_id ?? null, onLogged: refreshListenCounts })
  // Album search beyond the library (#365, #397): the MusicBrainz catalogue,
  // searched from the browser. Works with any service, or none.
  const catalogEnabled = true
  const catalog = useMemo(() => createCatalog({ client: musicbrainz }), [])
  // Library search's "More music" (#551): MusicBrainz for everyone, with or
  // without a service connected, its answers kept for a day.
  const searchMore = useMemo(() => createPrimarySearch({ primary: catalog.more }), [catalog])
  const catalogIndex = useMemo(() => libraryIndex(albums), [albums])
  const libraryArtists = useMemo(() => new Set(albums.flatMap(a => a.artists ?? [])), [albums])

  // A catalogue album opened from search isn't in the library: fetch its
  // label, track count and genres for the album page.
  useEffect(() => {
    if (!catalogEnabled || !detailsAlbumId || !isMbKey(detailsAlbumId) || !detailsFallback || detailsFallback.service_id !== detailsAlbumId) return
    if (detailsFallback.label != null || albums.some(a => a.service_id === detailsAlbumId)) return
    let cancelled = false
    catalog.album(detailsAlbumId).then(
      res => {
        if (cancelled || !res?.album) return
        setDetailsFallback(f => (f?.service_id === res.album.service_id ? { ...f, ...res.album } : f))
      },
      () => {},
    )
    return () => { cancelled = true }
  }, [catalogEnabled, catalog, detailsAlbumId, detailsFallback, albums])

  // Where a catalogue album can be heard (#397): Open in links on its page.
  const [albumLinks, setAlbumLinks] = useState({ id: null, links: [] })
  useEffect(() => {
    if (!detailsAlbumId || !isMbKey(detailsAlbumId)) return
    let cancelled = false
    catalog.album(detailsAlbumId).then(
      res => { if (!cancelled) setAlbumLinks({ id: detailsAlbumId, links: res?.links ?? [] }) },
      () => {},
    )
    return () => { cancelled = true }
  }, [catalog, detailsAlbumId])

  const handlePlay = useCallback(async (albumId) => {
    // No streaming service (#397): Play opens the setup, and the app comes
    // back to this album afterwards.
    if (!serviceConnectedRef.current) {
      startConnect(albumId)
      return 'no_service'
    }
    // Catalogue albums (#397) play through the Spotify album MusicBrainz
    // links to, when there is one.
    let spotifyId = albumId
    if (isMbKey(albumId)) {
      spotifyId = await linkedSpotifyId(albumId)
      if (!spotifyId) {
        showPlaybackErrorRef.current("Couldn't find this album on Spotify.")
        return 'not_linked'
      }
    }
    // Apple Music: deep-link to the native app instead of controlling playback
    if (serviceType === 'apple_music') {
      const album = albums.find(a => a.service_id === albumId)
      const url = album?.catalog_url || `https://music.apple.com/album/${albumId}`
      window.open(url, '_blank')
      return null
    }

    // Spotify: existing playback control via backend
    if (playingIdRef.current === albumId && isPlayingRef.current) {
      const err = await pause()
      if (err === 'pause_failed') showPlaybackErrorRef.current(CONTROL_FAILED)
      return null
    } else {
      const contextUri = `spotify:album:${spotifyId}`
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
      return err
    }
  }, [play, pause, serviceType, albums, startConnect])

  const handlePlayRef = useRef(handlePlay)
  // The album page's big Play (and its copy in the pinned header) ends the
  // browsing: on the phone, once the album starts, Now Playing opens (#465).
  // Track taps and Play anywhere else leave the screen alone.
  // On the phone, Play on the album that is already playing just opens Now
  // Playing: pausing there instead read as the button ignoring every other
  // tap (#467).
  const handleAlbumPagePlay = useCallback(async (albumId) => {
    const phone = isMobile && serviceType === 'spotify'
    if (phone && playingIdRef.current === albumId && isPlayingRef.current) {
      setNowPlayingOpen(true)
      return null
    }
    const err = await handlePlay(albumId)
    if (!phone) return err
    if (!err) setNowPlayingOpen(true)
    else if (err === 'no_device') setPendingPlayIntent(i => (i ? { ...i, openNowPlaying: true } : i))
    return err
  }, [handlePlay, isMobile, serviceType])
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
  // Skips show the guessed new track at once, from the album's track list
  // (#344). Arguments from the caller (a click event) are ignored.
  const skipGuessRef = useRef(null)
  skipGuessRef.current = delta => skipGuess(peekTracks(nowPlayingServiceId), playback.track, delta)
  // The song a skip would land on, for the mini player's sliding words (#492).
  const peekSkip = useCallback(delta => skipGuessRef.current(delta), [])
  const guardedPrevious = useMemo(
    () => guardControl(() => previousTrack(skipGuessRef.current(-1))), [guardControl, previousTrack])
  const guardedNext = useMemo(
    () => guardControl(() => nextTrack(skipGuessRef.current(1))), [guardControl, nextTrack])
  const guardedSeek = useMemo(() => guardControl(seek), [guardControl, seek])
  const guardedSetVolume = useMemo(() => guardControl(setVolume), [guardControl, setVolume])
  handlePlayRef.current = handlePlay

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
          err = await playTrack(intent.trackUri, intent.contextUri)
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
      if (intent.openNowPlaying) setNowPlayingOpen(true)
      setDevicePickerOpen(false)
      setPendingPlayIntent(null)
      setPickerRestrictedDevice(false)
    }
  }, [pendingPlayIntent, transferPlayback, play, playTrack])

  const handlePlayTrack = useCallback(async (trackUri, contextUri = null) => {
    if (!serviceConnectedRef.current) {
      startConnect(contextUri?.startsWith('spotify:album:') ? contextUri.slice('spotify:album:'.length) : null)
      return 'no_service'
    }
    // A catalogue album's tracks aren't Spotify tracks: play the album.
    if (trackUri.startsWith('spotify:track:mb:') && contextUri) return handlePlayRef.current(contextUri.replace('spotify:album:', ''))
    const err = await playTrack(trackUri, contextUri)
    if (err === 'no_device') {
      setPendingPlayIntent({ type: 'track', trackUri, contextUri })
      setDevicePickerOpen(true)
    }
    return err
  }, [playTrack, startConnect])

  // An artist link anywhere opens that artist's page in the Library.
  function handleArtistClick(artistName) {
    navPush()
    setView('library')
    setLibrarySubView('artists')
    setLibraryPage({ kind: 'artist', key: artistName })
  }

  // A label link (album row, album page, artist page) opens that label's page
  // in the Library.
  function handleLabelClick(label, album) {
    const groups = groupByLabel(albums, labelAliases)
    const wanted = normalizeLabel(splitLabels(label)[0] ?? '').key
    const group = groups.find(g => g.key === wanted || g.aliasedFrom?.some(f => f.rawKey === wanted))
      ?? groups.find(g => g.albums.some(a => a.service_id === album?.service_id))
    navPush()
    setView('library')
    setLibrarySubView('labels')
    if (group) setLibraryPage({ kind: 'label', key: group.key })
    // A label with nothing in the library: what Spotify has on it (#365).
    else if (catalogEnabled && label) setLibraryPage({ kind: 'spotify-label', key: splitLabels(label)[0] ?? label })
  }

  // An artist from Spotify (#365): their library page when they're in the
  // library, else a page with what Spotify has.
  function handleOpenCatalogArtist({ id, name }) {
    navPush()
    closeAlbum()
    setView('library')
    setLibrarySubView('artists')
    if (albums.some(a => a.artists?.includes(name))) setLibraryPage({ kind: 'artist', key: name })
    else setLibraryPage({ kind: 'spotify-artist', key: id, name })
  }

  // Add a catalogue album to the library (#397), shown at once. With Spotify
  // connected and the album in Spotify, it's saved there too and becomes the
  // Spotify album; otherwise it's kept in Bummer (user_albums).
  // useSavedAlbums says so if it fails.
  const [savingIds, setSavingIds] = useState(() => new Set())
  async function handleAddToLibrary(album) {
    const id = album.service_id
    // A tap on + leaves the search field focused on iOS, so the next swipe
    // would only close the keyboard instead of scrolling (#496).
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    setSavingIds(prev => new Set(prev).add(id))
    try {
      // The full album (label, track count, genres) and the hints for
      // finding it in Spotify; usually cached already.
      let full = { ...album, artists: (album.artists ?? []).map(a => (typeof a === 'string' ? { name: a } : a)) }
      let hints = {}
      try {
        const detail = await catalog.album(id)
        full = { ...full, ...detail.album }
        hints = { spotifyId: spotifyIdFromLinks(detail.links), barcode: detail.barcode }
      } catch { /* save what we have */ }
      const keptAs = await saveAlbum(full, hints)
      // Saved in Spotify: an open album page follows it to the Spotify album.
      if (keptAs && keptAs !== id && detailsAlbumIdRef.current === id) setDetailsAlbumId(keptAs)
    } finally {
      setSavingIds(prev => { const next = new Set(prev); next.delete(id); return next })
    }
  }

  // Remove from library (#397): out of Bummer, and out of Spotify for a
  // Spotify album; its tags are kept for if it comes back. From the album
  // page, the page closes.
  function handleRemoveFromLibrary(album) {
    if (detailsAlbumIdRef.current === album.service_id) albumBack()
    removeAlbum(album.service_id)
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
    return res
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

  // Edit mode in the Library filter (#275): a dragged tag or folder was
  // dropped. Shown at once; put back with a notice if the save fails.
  async function handleTagTreeDrop(drag, target) {
    const plan = planTreeDrop({ folders, collections, collectionFoldersMap }, drag, target)
    if (!plan) return
    if (plan.kind === 'folder') {
      const previous = folders
      setFolders(applyFolderPlan(folders, plan))
      const index = plan.siblingIds.indexOf(plan.id)
      const moved = !plan.moved || await folderWrite(`/folders/${plan.id}/move`, {
        method: 'PUT',
        body: JSON.stringify({ parent_tag_id: plan.parentId, position: index }),
      }, "Couldn't move the folder.")
      const ordered = moved && await folderWrite('/folders/reorder', {
        method: 'PUT',
        body: JSON.stringify({ parent_tag_id: plan.parentId, folder_ids: plan.siblingIds }),
      }, "Couldn't save the new order.")
      if (!ordered) setFolders(previous)
      await refreshFolders()
      return
    }
    if (plan.folderIds) handleSetCollectionFolders(plan.id, plan.folderIds)
    if (plan.order) {
      const previous = collections
      setCollections(applyTagOrder(collections, plan.order))
      try {
        const res = await apiFetch('/collections/reorder', {
          method: 'PUT',
          body: JSON.stringify({ collection_ids: plan.order }),
        }, sessionRef.current)
        if (!res.ok) throw new Error('reorder failed')
      } catch {
        setCollections(previous)
        notify(`Couldn't save the new order. ${SAVE_FAILED}`)
      }
    }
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
      notify(`Couldn't move the tag. ${SAVE_FAILED}`)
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

  function handleEditTags(album, anchorEl) {
    setTagPicker({ album, anchorEl: anchorEl ?? null })
  }

  // Tag picker: add the album to a tag or take it out. Shown at once (the
  // checkbox, the badge and the tag's album count), put back if the save fails.
  async function handlePickerToggle(albumId, collectionId, add) {
    const apply = (adding) => {
      if (adding) addAlbumsToCollection(collectionId, [albumId])
      else removeAlbumFromCollection(collectionId, albumId)
      setCollections(prev => prev.map(c =>
        c.id === collectionId && c.album_count != null
          ? { ...c, album_count: Math.max(0, c.album_count + (adding ? 1 : -1)) }
          : c
      ))
    }
    apply(add)
    try {
      const res = add
        ? await apiFetch(`/collections/${collectionId}/albums`, {
          method: 'POST',
          body: JSON.stringify({ service_id: albumId }),
        }, sessionRef.current)
        : await apiFetch(`/collections/${collectionId}/albums/${albumId}`, { method: 'DELETE' }, sessionRef.current)
      if (!res.ok) throw await errorFromResponse(res)
    } catch {
      apply(!add)
      notify(`Couldn't update the tag. ${SAVE_FAILED}`)
    }
  }

  // "New tag" in the picker: make the tag, then put the album in it.
  async function handleCreateTagFromPicker(albumId, name) {
    const created = await handleCreateCollection(name)
    if (!created) return
    await handlePickerToggle(albumId, created.id, true)
  }

  // Auth gate
  // Back from Spotify: the callback path, or the preview proxy's error redirect.
  const isSpotifyCallback = window.location.pathname === '/auth/spotify/callback' ||
    new URLSearchParams(window.location.search).has('spotify_error')
  const hasLocalClientId = !!localStorage.getItem('spotify_client_id')
  // Onboarding check state: 'idle' | 'checking' | 'check_failed' | 'needs_onboarding' | 'ready'
  const [connectionCheckError, setConnectionCheckError] = useState(null)
  const [onboardingCheckState, setOnboardingCheckState] = useState(() => {
    if (!session) return 'idle'
    if (isSpotifyCallback) return 'needs_onboarding' // OnboardingWizard handles callback
    if (hasLocalClientId) return 'ready'
    return 'checking'
  })

  // Transition from 'idle' once session arrives
  if (onboardingCheckState === 'idle' && session) {
    if (isSpotifyCallback) {
      setOnboardingCheckState('needs_onboarding')
    } else if (hasLocalClientId) {
      setOnboardingCheckState('ready')
    } else {
      setOnboardingCheckState('checking')
    }
  }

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
          // The backend already holds this user's Spotify refresh token and
          // makes every Spotify call with it, so a new browser needs no
          // second Spotify sign-in (#384). If that token turns out to be
          // dead, the backend answers spotify_reauth_required and the
          // reconnect flow below takes over.
          localStorage.setItem('spotify_client_id', data.client_id)
          setServiceConnected(true)
          setOnboardingCheckState('ready')
        } else {
          // No service connected (#397): straight into the app. Setup runs
          // when the person chooses to connect one.
          setServiceConnected(false)
          setOnboardingCheckState('ready')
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
  }, [onboardingCheckState, session])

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

  // Backend says no service is connected after all (#397): stop calling
  // Spotify-backed routes, quietly.
  useEffect(() => {
    const onNoService = () => {
      localStorage.removeItem('spotify_client_id')
      setServiceConnected(false)
    }
    window.addEventListener(NO_SERVICE_EVENT, onNoService)
    return () => window.removeEventListener(NO_SERVICE_EVENT, onNoService)
  }, [])

  // Backend says Spotify is rate-limiting us (quota exhausted or burst limit):
  // show a calm notice until the backoff ends. Polling pauses in api.js.
  const [spotifyRateLimitedUntil, setSpotifyRateLimitedUntil] = useState(0)
  useEffect(() => {
    // A background request (polling, the automatic refresh) that hits the
    // limit pauses polling (api.js) but puts up no banner (#327).
    const onRateLimited = (e) => { if (!e.detail?.background) setSpotifyRateLimitedUntil(e.detail?.until ?? 0) }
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
    const onDown = (e) => { if (!e.detail?.background) setSpotifyDownUntil(Date.now() + SPOTIFY_DOWN_BANNER_MS) }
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
      // eslint-disable-next-line react-hooks/set-state-in-effect -- loads data once signed in and onboarded
      loadData()
      // Warm the other views' code once the first screen is up (#232).
      prefetchViews()
    }
  }, [loadData, hasSession, onboardingCheckState])

  // Stable props for the memoized screens (#317). Home, Library, Digest and
  // Settings stay mounted (#295); with these, a change they don't show (the
  // now-playing pane, a picker, the playback bar) doesn't re-render them.
  const onPlay = useStableCallback(handlePlay)
  const onPlayTrack = useStableCallback(handlePlayTrack)
  const onLogout = useStableCallback(handleLogout)
  const onArtistClick = useStableCallback(handleArtistClick)
  const onLabelClick = useStableCallback(handleLabelClick)
  const onOpenCatalogArtist = useStableCallback(handleOpenCatalogArtist)
  const onAddToLibrary = useStableCallback(handleAddToLibrary)
  const onOpenCatalogLabel = useStableCallback(name => handleLabelClick(name))
  const catalogValue = useMemo(() => (catalogEnabled ? {
    catalog,
    more: searchMore,
    index: catalogIndex,
    libraryArtists,
    savingIds,
    onSave: onAddToLibrary,
    onOpenAlbum: openAlbum,
    onOpenArtist: onOpenCatalogArtist,
    onOpenLabel: onOpenCatalogLabel,
  } : null), [catalogEnabled, catalog, searchMore, catalogIndex, libraryArtists, savingIds, onAddToLibrary, openAlbum, onOpenCatalogArtist, onOpenCatalogLabel])
  const onEditTags = useStableCallback(handleEditTags)
  // Library and Home tiles, Library rows and artist/label page rows pass what they show; the menu uses the library's
  // copy of the album (label, artists as names) when there is one.
  const onAlbumMenu = useStableCallback((album, el) => {
    const full = albums.find(a => a.service_id === album.service_id) ?? album
    setAlbumMenu({ album: full, el })
  })
  const closeAlbumMenu = useCallback(() => setAlbumMenu(null), [])
  const closeMenuRotation = useCallback(() => setMenuRotation(null), [])
  const onCreateTag = useStableCallback(handleCreateCollectionInFolder)
  const onCreateFolder = useStableCallback(handleCreateFolder)
  const onRenameTag = useStableCallback(handleRenameCollection)
  const onDeleteTag = useStableCallback(handleDeleteCollection)
  const onTreeDrop = useStableCallback(handleTagTreeDrop)
  const onLibraryTabChange = useStableCallback(v => { navClear(); closeAlbum(); setLibrarySubView(v) })
  const switchTab = useCallback(tab => {
    navClear()
    closeAlbum()
    setView(tab)
    if (tab === 'library') setLibraryPage(null)
    setSearch('')
  }, [closeAlbum, navClear])
  // Just the Playback step after connecting a service, for someone who took
  // the tour without one (#397).
  const [tourOnlyPlayback, setTourOnlyPlayback] = useState(() => pendingTour() === 'playback' && tourSeen())
  const tourStepList = useMemo(() => {
    const steps = tourSteps({ isMobile, serviceConnected })
    return tourOnlyPlayback ? steps.filter(s => s.id === 'player') : steps
  }, [isMobile, serviceConnected, tourOnlyPlayback])
  const showTourStep = useCallback(step => {
    if (!step.view) return
    setTagPicker(null)
    setNowPlayingOpen(false)
    switchTab(step.view)
    if (step.view === 'library') setLibrarySubView('albums')
  }, [switchTab])
  const closeTour = useCallback(() => {
    clearTourPending()
    markTourSeen()
    setTourOpen(false)
    setTourOnlyPlayback(false)
    setTagPicker(null)
    switchTab('home')
  }, [switchTab])
  const onStartTour = useCallback(() => setTourOpen(true), [])
  const appReady = hasSession && onboardingCheckState === 'ready' && !albumsLoading

  // Back from connecting a service (#397): open the album Play was pressed on.
  useEffect(() => {
    if (!appReady || !serviceConnected) return
    const timer = setTimeout(() => {
      let id = null
      try {
        id = sessionStorage.getItem(CONNECT_RETURN_KEY)
        sessionStorage.removeItem(CONNECT_RETURN_KEY)
      } catch { /* storage blocked */ }
      if (id) openAlbum(id, albumsRef.current.find(a => a.service_id === id) ?? null)
    })
    return () => clearTimeout(timer)
  }, [appReady, serviceConnected, openAlbum])

  // Just connected Spotify, with albums saved without it (#397): ask once
  // whether to add them there too.
  const [offerSpotifyAdd, setOfferSpotifyAdd] = useState(false)
  // Asked after the first sync, so saved albums already in the Spotify
  // library have joined it and aren't counted; the flag waits until then.
  useEffect(() => {
    if (!appReady || !serviceConnected || !librarySynced) return
    let flagged = false
    try {
      flagged = !!localStorage.getItem(OFFER_SPOTIFY_ADD_KEY)
      localStorage.removeItem(OFFER_SPOTIFY_ADD_KEY)
    } catch { /* storage blocked */ }
    // The starter album (#397) isn't counted: the person didn't pick it.
    if (flagged && savedAlbumsRef.current.some(a => !a.starter)) setOfferSpotifyAdd(true)
  }, [appReady, serviceConnected, librarySynced])
  async function handleAddSavedToSpotify() {
    const outcome = await addSavedToSpotify()
    if (!outcome) notify("Couldn't add your saved albums to Spotify.", { key: 'to-spotify' })
  }
  const addToSpotifySheet = offerSpotifyAdd && !tourOpen && (
    <AddToSpotifySheet
      count={savedAlbums.filter(a => !a.starter).length}
      desktop={!isMobile}
      onAdd={handleAddSavedToSpotify}
      onClose={() => setOfferSpotifyAdd(false)}
    />
  )

  // The player with no service shows the album opened last (#397).
  const [lastOpenedAlbum, setLastOpenedAlbum] = useState(null)
  const openedAlbum = detailsAlbumId ? (albums.find(a => a.service_id === detailsAlbumId) ?? (detailsFallback?.service_id === detailsAlbumId ? detailsFallback : null)) : null
  if (openedAlbum && openedAlbum !== lastOpenedAlbum) setLastOpenedAlbum(openedAlbum)
  const playerInvite = useMemo(
    () => (serviceConnected ? null : { album: lastOpenedAlbum, onConnect: () => startConnect(lastOpenedAlbum?.service_id ?? null) }),
    [serviceConnected, lastOpenedAlbum, startConnect],
  )
  useEffect(() => {
    // Once for anyone who hasn't seen it (#391), and after the setup wizard.
    // Demo previews only show it after the demo setup wizard, not on every Reset.
    const unseen = !tourSeen() && !(__DEMO_MODE__ && demoActive())
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the tour once the app is up
    if (appReady && (pendingTour() || unseen)) setTourOpen(true)
  }, [appReady])
  const openArtistPage = useCallback(row => { navPush(); setLibraryPage({ kind: 'artist', key: row.key }) }, [navPush])
  const openLabelPage = useCallback(row => { navPush(); setLibraryPage({ kind: 'label', key: row.key }) }, [navPush])
  const closeLibraryPage = useCallback(() => { if (!goBack()) setLibraryPage(null) }, [goBack])
  // Tapping the tab you are already on (#343), as on iOS. Deeper in the tab
  // (an album, artist or label page, a tag's albums, the folder manager) it
  // goes back to the tab's main screen: the one the trail started from when
  // that is in this tab, so its search, filter and place come back too.
  // On the main screen it scrolls it to the top.
  const tabStackRef = useRef(null)
  const [demoMenuEnabled] = useState(() => __DEMO_MODE__ && demoMenuAvailable())
  // Five quick taps on Settings open the secret demo menu (preview and beta builds only).
  const demoMenu = useDemoMenu({ enabled: demoMenuEnabled })
  const pressTab = useStableCallback(tab => {
    if (__DEMO_MODE__) demoMenu.onTab(tab)
    const current = view === 'home' || view === 'digest' || view === 'settings' ? view : 'library'
    if (tab !== current) return switchTab(tab)
    const atRoot = view === tab && !detailsAlbumId && nav.depth === 0 && !(tab === 'library' && libraryPage)
    if (atRoot) {
      scrollToTop(tabStackRef.current?.querySelector(`:scope > [data-tab="${tab}"]`))
      return
    }
    if (nav.bottom?.view === tab && nav.root()) return
    switchTab(tab)
  })
  const manageFolders = useCallback(() => setView('folder-manager'), [])
  // Which screen is showing, as a slug, for the health stats (#508). Never
  // what's on it: no album, artist, label or search text.
  const screenSlug = nowPlayingOpen
    ? 'now-playing'
    : detailsAlbumId
      ? 'album'
      : view === 'library'
        ? (libraryPage?.kind ?? (search ? 'library-search' : `library-${librarySubView}`))
        : view
  useEffect(() => { recordView(screenSlug) }, [screenSlug])
  const artistGroups = useMemo(
    () => (libraryPage?.kind === 'artist' ? groupByArtist(albums) : null),
    [libraryPage?.kind, albums],
  )
  const labelGroups = useMemo(
    () => (libraryPage?.kind === 'label' ? groupByLabel(albums, labelAliases) : null),
    [libraryPage?.kind, albums, labelAliases],
  )
  const tagTree = useMemo(() => buildTagTree(folders, collections, collectionFoldersMap), [folders, collections, collectionFoldersMap])

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={28} />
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

  if (onboardingCheckState === 'checking') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={28} />
      </div>
    )
  }

  if (onboardingCheckState === 'needs_onboarding' || isSpotifyCallback || connecting) {
    const cancellable = connecting && onboardingCheckState === 'ready' && !isSpotifyCallback
    return (
      <OnboardingWizard
        session={session}
        reauth={spotifyReauth}
        onCancel={cancellable ? () => setConnecting(false) : null}
        onComplete={() => {
          // A new user gets the walkthrough once the app opens (#355).
          if (!spotifyReauth) markTourAfterConnect()
          if (!spotifyReauth) {
            try { localStorage.setItem(OFFER_SPOTIFY_ADD_KEY, '1') } catch { /* storage blocked */ }
          }
          window.location.reload()
        }}
      />
    )
  }

  if (error) return (
    <ErrorState
      error={error}
      kind={spotifyRateLimited ? 'rate_limited' : (!online ? 'offline' : undefined)}
      onRetry={() => loadData({ userInitiated: true })}
      retrying={albumsLoading}
    />
  )

  const detailsAlbum = detailsAlbumId
    ? albums.find(a => a.service_id === detailsAlbumId)
      || (detailsFallback?.service_id === detailsAlbumId ? detailsFallback : null)
    : null
  let albumPage = null
  if (detailsAlbum) {
    const memberIds = albumCollectionMap[detailsAlbumId] || []
    const detailsCollections = collections.filter(c => memberIds.includes(c.id))
    const filed = filedUnder(detailsAlbum, builtInForAlbumPage)
    albumPage = (
      <AlbumPage
        key={detailsAlbumId}
        album={detailsAlbum}
        tracks={detailsTracks}
        stats={detailsStats}
        collections={detailsCollections}
        playingTrack={nowPlayingServiceId === detailsAlbumId ? playback.track : null}
        backLabel={backLabelFor(nav.top, albumBackLabel(view))}
        onBack={albumBack}
        onPlay={handleAlbumPagePlay}
        onPlayTrack={handlePlayTrack}
        onArtistClick={(name) => {
          closeAlbum()
          const ref = (detailsAlbum.artists ?? []).find(a => typeof a === 'object' && a?.name === name)
          if (!libraryArtists.has(name) && ref?.id && catalogEnabled) handleOpenCatalogArtist({ id: ref.id, name })
          else handleArtistClick(name)
        }}
        onLabelClick={(label) => { closeAlbum(); handleLabelClick(label, detailsAlbum) }}
        inLibrary={!catalogEnabled || albums.some(a => a.service_id === detailsAlbumId)}
        onAddToLibrary={catalogEnabled ? onAddToLibrary : undefined}
        adding={savingIds.has(detailsAlbumId)}
        rotation={rotationMap[detailsAlbumId] ?? null}
        onSetRotation={setRotation}
        onCopyLink={copyAlbumLink}
        onEditTags={onEditTags}
        onRemoveFromLibrary={catalogEnabled ? handleRemoveFromLibrary : undefined}
        links={albumLinks.id === detailsAlbumId ? albumLinks.links : EMPTY_LINKS}
        listenCount={listenCounts?.[detailsAlbumId] ?? null}
        genres={filed.genres}
        decade={filed.decade}
      />
    )
  }

  // The Library (#263): the Albums / Artists / Labels list, or the artist or
  // label page opened from it.
  function renderLibrary(mobile) {
    if (albumsLoading && albums.length === 0) {
      return (
        <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
          <Spinner size={28} />
        </div>
      )
    }
    const pageProps = {
      listenCounts,
      onBack: closeLibraryPage,
      backLabel: backLabelFor(nav.top, 'Back'),
      onPlay,
      onFetchTracks: handleFetchTracks,
      onPlayTrack,
      onOpenAlbum: openAlbum,
      playingId: indicatorAlbumId,
      playingTrackName: playback.track?.name ?? null,
      playbackPaused: !playback.is_playing,
      albumCollectionMap,
      onEditTags,
      onAlbumMenu,
    }
    // The artist and label pages scroll inside themselves, below their bar (#291).
    const pageWrap = mobile ? 'flex-1 min-h-0 flex flex-col' : 'flex-1 min-h-0 flex flex-col pb-20'
    if (libraryPage?.kind === 'artist') {
      const group = artistGroups?.find(g => g.key === libraryPage.key)
      if (group) {
        return (
          <div className={pageWrap}>
            <ArtistPage group={group} imageUrl={artistImages[group.name] ?? null} onLabelClick={onLabelClick} labelAliases={labelAliases} {...pageProps} />
          </div>
        )
      }
    }
    if (libraryPage?.kind === 'spotify-artist' || libraryPage?.kind === 'spotify-label') {
      const isArtist = libraryPage.kind === 'spotify-artist'
      return (
        <div className={pageWrap}>
          <SpotifyGroupPage
            key={`${libraryPage.kind}:${libraryPage.key}`}
            kind={isArtist ? 'artist' : 'label'}
            id={isArtist ? libraryPage.key : null}
            name={isArtist ? libraryPage.name : libraryPage.key}
            onBack={closeLibraryPage}
            backLabel={backLabelFor(nav.top, 'Back')}
          />
        </div>
      )
    }
    if (libraryPage?.kind === 'label') {
      const group = labelGroups?.find(g => g.key === libraryPage.key)
      if (group) {
        return (
          <div className={pageWrap}>
            <LabelPage
              group={group}
              logo={labelLogos[group.key] ?? null}
              logoPending={group.kind === 'label' && !(group.key in labelLogos)}
              onArtistClick={onArtistClick}
              {...pageProps}
            />
          </div>
        )
      }
    }
    const libraryList = (
      <LibraryView
        tab={librarySubView}
        filter={libraryFilter}
        onFilterChange={setLibraryFilter}
        tagsError={!!collectionsError}
        onRetryTags={retryLoadData}
        onTabChange={onLibraryTabChange}
        albums={albums}
        folders={folders}
        collections={collections}
        collectionFoldersMap={collectionFoldersMap}
        albumCollectionMap={albumCollectionMap}
        listenCounts={listenCounts}
        artistGenres={artistGenres ?? EMPTY_OBJECT}
        labelAliases={labelAliases}
        artistImages={artistImages}
        labelLogos={labelLogos}
        rotationMap={rotationMap}
        onSetRotation={setRotation}
        search={search}
        onSearchChange={setSearch}
        emptyMessage=""
        playingId={indicatorAlbumId}
        playbackPaused={!playback.is_playing}
        onAlbumMenu={onAlbumMenu}
        onOpenAlbum={openAlbum}
        onArtistClick={onArtistClick}
        onLabelClick={onLabelClick}
        onOpenArtist={openArtistPage}
        onOpenLabel={openLabelPage}
        onEditTags={onEditTags}
        onCreateTag={onCreateTag}
        onCreateFolder={onCreateFolder}
        onManageFolders={manageFolders}
        onRenameTag={onRenameTag}
        onDeleteTag={onDeleteTag}
        onTreeDrop={onTreeDrop}
      />
    )
    const list = mobile ? libraryList : <div className="flex-1 flex min-h-0 pb-20">{libraryList}</div>
    // Reached from another screen (a tag link on an album page): a bar with
    // Back to it, as on the album, artist and label pages (#336).
    // Always in the same wrapper, so the list isn't rebuilt when the bar comes or goes.
    const showBar = !!nav.top && view === 'library' && !detailsAlbumId
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {showBar && <PageBar title={asPicks(libraryFilter).length === 1 && asPicks(libraryFilter)[0].kind === 'tag' ? 'Tag' : 'Library'} backLabel={backLabelFor(nav.top, 'Back')} onBack={closeLibraryPage} />}
        {list}
      </div>
    )
  }

  // Mobile layout
  if (isMobile) {
    const miniBarVisible = playback.track || (!playback.device && !playback.is_playing)
    return (
      <CatalogProvider value={catalogValue}>
      <div className="app flex flex-col h-[var(--app-height)] pt-[var(--app-top-inset)]">
        {rateLimitNotice}
        <div ref={setContentEl} data-testid="mobile-content-area" className="relative flex-1 overflow-hidden flex flex-col" style={{ paddingBottom: miniBarVisible ? 'calc(106px + var(--tab-bar-inset))' : 'calc(50px + var(--tab-bar-inset))' }}>
          {albumPage}
          {/* The tab screens stay built once opened; switching tabs only
              hides and shows them, so nothing reloads or flashes (#295). */}
          <TabStack ref={tabStackRef} className="flex-1">
            <TabPane active={view === 'home'} tabId="home" className="overflow-y-auto overflow-x-hidden overscroll-y-contain">
              <HomePage onPlay={onPlay} onAlbumMenu={onAlbumMenu} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} onOpenAlbum={openAlbum} active={view === 'home'} />
            </TabPane>
            <TabPane active={view === 'library'} tabId="library" className="flex flex-col overflow-hidden">
              {renderLibrary(true)}
            </TabPane>
            <TabPane active={view === 'digest'} tabId="digest" className="overflow-hidden">
              <DigestView onPlay={onPlay} session={session} onOpenAlbum={openAlbum} active={view === 'digest'} listenCounts={listenCounts} albumCollectionMap={albumCollectionMap} rotationMap={rotationMap} />
            </TabPane>
            <TabPane active={view === 'settings'} tabId="settings" className="relative flex flex-col">
              <SettingsPage onLogout={onLogout} session={session} onStartTour={onStartTour} albums={albums} collections={collections} serviceConnected={serviceConnected} onConnectService={connectFromSettings} onDisconnectService={disconnectService} />
              {__DEMO_MODE__ && demoMenu.open && <DemoMenu onClose={demoMenu.close} />}
            </TabPane>
            {view === 'folder-manager' && (
              <div className="[grid-area:1/1] min-h-0 overflow-hidden">
                <FolderManagerPage
                  allFolders={folders}
                  onCreate={createFolder}
                  onRename={handleRenameFolder}
                  onDelete={handleDeleteFolder}
                  onMove={handleMoveFolder}
                  onReorder={handleReorderFolders}
                  onClose={() => setView('library')}
                />
              </div>
            )}
          </TabStack>
        </div>

        {albumMenu && (
          <AlbumContextMenu
            album={albumMenu.album}
            origin={albumMenu.el?.querySelector?.('[data-tile-cover]') ?? null}
            returnFocus={albumMenu.el}
            playing={indicatorAlbumId === albumMenu.album.service_id && !!playback.is_playing}
            rotation={rotationMap[albumMenu.album.service_id] ?? null}
            onClose={closeAlbumMenu}
            onPlay={album => onPlay(album.service_id)}
            onRotation={album => setMenuRotation({ album, anchor: rectOf(albumMenu.el) })}
            onTags={album => onEditTags(album, albumMenu.el)}
            onArtist={name => onArtistClick(name)}
            onLabel={(label, album) => onLabelClick(label, album)}
            onCopyLink={copyAlbumLink}
            onRemove={catalogEnabled && albums.some(a => a.service_id === albumMenu.album.service_id) ? handleRemoveFromLibrary : undefined}
          />
        )}
        {menuRotation && (
          <RotationChooser
            isMobile={isMobile}
            album={menuRotation.album}
            anchor={menuRotation.anchor}
            value={rotationMap[menuRotation.album.service_id] ?? null}
            onPick={level => setRotation(menuRotation.album.service_id, level)}
            onClose={closeMenuRotation}
          />
        )}
        {tagPicker && (
          <TagPicker
            album={tagPicker.album}
            anchorEl={tagPicker.anchorEl}
            tree={tagTree}
            collections={collections}
            albumCollectionMap={albumCollectionMap}
            onToggle={(collectionId, add) => handlePickerToggle(tagPicker.album.service_id, collectionId, add)}
            onCreate={(name) => handleCreateTagFromPicker(tagPicker.album.service_id, name)}
            onClose={() => setTagPicker(null)}
          />
        )}

        <FullScreenNowPlaying
          detailsAlbum={nowPlayingDetailsAlbum}
          onOpenAlbum={openAlbum}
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
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
          onSeek={guardedSeek}
          sheetRef={nowPlayingSheetRef}
        />

        <MiniPlaybackBar
          state={playback}
          albumImageUrl={nowPlayingImageUrl}
          onPlayPause={() => playback.is_playing ? pause() : play()}
          onExpand={() => setNowPlayingOpen(true)}
          onNext={guardedNext}
          onPrevious={guardedPrevious}
          peekSkip={peekSkip}
          onExpandDrag={expandDrag}
          onExpandEnd={expandEnd}
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
          invite={playerInvite}
        />

        <BottomTabBar
          activeTab={view === 'home' || view === 'digest' || view === 'settings' ? view : 'library'}
          onTabChange={pressTab}
          syncing={albumsLoading || syncing}
        />

        {devicePickerMounted && (
          <DevicePicker
            open={devicePickerShown}
            onClose={() => { setDevicePickerOpen(false); setPendingPlayIntent(null); setPickerRestrictedDevice(false); setDevicePickerMounted(false) }}
            onFetchDevices={fetchDevices}
            onDeviceSelected={handleModalDeviceSelected}
            restrictedDevice={pickerRestrictedDevice}
            connectingDeviceId={connectingDeviceId}
            sheet
          />
        )}
        <Notices bottom="calc(120px + var(--tab-bar-inset))" />
        {tourOpen && appReady && <Tour steps={tourStepList} onShowStep={showTourStep} onClose={closeTour} />}
        {addToSpotifySheet}
      </div>
      </CatalogProvider>
    )
  }

  // Desktop layout
  return (
    <CatalogProvider value={catalogValue}>
    <div className="app flex flex-col h-[var(--app-height)]">
      {rateLimitNotice}

      <div className="flex-1 flex min-h-0">
      <SideRail
        active={view === 'home' || view === 'digest' || view === 'settings' ? view : 'library'}
        syncing={albumsLoading || syncing}
        onChange={pressTab}
      />
      <div className="relative flex-1 min-w-0 overflow-hidden flex flex-col">
        {albumPage}
        {/* Tab screens stay built once opened, only hidden (#295). */}
        <TabStack ref={tabStackRef} className="flex-1">
          <TabPane active={view === 'home'} tabId="home" className="overflow-y-auto pb-20">
            <HomePage onPlay={onPlay} onAlbumMenu={onAlbumMenu} session={session} playingId={indicatorAlbumId} playbackPaused={!playback.is_playing} onOpenAlbum={openAlbum} active={view === 'home'} />
          </TabPane>
          <TabPane active={view === 'library'} tabId="library" className="flex flex-col">
            {renderLibrary(false)}
          </TabPane>
          <TabPane active={view === 'digest'} tabId="digest" className="overflow-y-auto pb-20">
            <DigestView onPlay={onPlay} session={session} onOpenAlbum={openAlbum} active={view === 'digest'} listenCounts={listenCounts} albumCollectionMap={albumCollectionMap} rotationMap={rotationMap} />
          </TabPane>
          <TabPane active={view === 'settings'} tabId="settings" className="relative flex flex-col">
            <SettingsPage onLogout={onLogout} session={session} onStartTour={onStartTour} albums={albums} collections={collections} serviceConnected={serviceConnected} onConnectService={connectFromSettings} onDisconnectService={disconnectService} />
            {__DEMO_MODE__ && demoMenu.open && <DemoMenu onClose={demoMenu.close} />}
          </TabPane>
          {view === 'folder-manager' && (
            <div className="[grid-area:1/1] min-h-0 overflow-hidden">
              <FolderManagerPage
                allFolders={folders}
                onCreate={createFolder}
                onRename={handleRenameFolder}
                onDelete={handleDeleteFolder}
                onMove={handleMoveFolder}
                onReorder={handleReorderFolders}
                onClose={() => setView('library')}
              />
            </div>
          )}
        </TabStack>

      </div>
      </div>
      {albumMenu && (
        <AlbumContextMenu
          album={albumMenu.album}
          origin={albumMenu.el?.querySelector?.('[data-tile-cover]') ?? null}
          returnFocus={albumMenu.el}
          playing={indicatorAlbumId === albumMenu.album.service_id && !!playback.is_playing}
          rotation={rotationMap[albumMenu.album.service_id] ?? null}
          onClose={closeAlbumMenu}
          onPlay={album => onPlay(album.service_id)}
          onRotation={album => setMenuRotation({ album, anchor: rectOf(albumMenu.el) })}
          onTags={album => onEditTags(album, albumMenu.el)}
          onArtist={name => onArtistClick(name)}
          onLabel={(label, album) => onLabelClick(label, album)}
          onCopyLink={copyAlbumLink}
          onRemove={catalogEnabled && albums.some(a => a.service_id === albumMenu.album.service_id) ? handleRemoveFromLibrary : undefined}
        />
      )}
      {menuRotation && (
        <RotationChooser
          isMobile={isMobile}
          album={menuRotation.album}
          anchor={menuRotation.anchor}
          value={rotationMap[menuRotation.album.service_id] ?? null}
          onPick={level => setRotation(menuRotation.album.service_id, level)}
          onClose={closeMenuRotation}
        />
      )}
      {tagPicker && (
        <TagPicker
          album={tagPicker.album}
          anchorEl={tagPicker.anchorEl}
            tree={tagTree}
          collections={collections}
          albumCollectionMap={albumCollectionMap}
          onToggle={(collectionId, add) => handlePickerToggle(tagPicker.album.service_id, collectionId, add)}
          onCreate={(name) => handleCreateTagFromPicker(tagPicker.album.service_id, name)}
          onClose={() => setTagPicker(null)}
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
        onConnect={playerInvite?.onConnect ?? null}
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
        onFocusAlbum={(id) => openAlbum(id, nowPlayingDetailsAlbum)}
        onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
        invite={playerInvite}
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
      {tourOpen && appReady && <Tour steps={tourStepList} onShowStep={showTourStep} onClose={closeTour} />}
      {addToSpotifySheet}
    </div>
    </CatalogProvider>
  )
}
