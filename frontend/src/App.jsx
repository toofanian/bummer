import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

// Normalize artist entries to plain strings. Backend may send either
// "Artist Name" or {"name": "Artist Name", "id": "..."} depending on
// cache state. This ensures the frontend always sees strings.
// The album page's Back link is named after the screen it returns to.
const VIEW_LABELS = { home: 'Home', library: 'Library', tags: 'Tags', digest: 'Digest' }
function albumBackLabel(view) {
  return VIEW_LABELS[view] || 'Back'
}

// Back is named after the screen it returns to (#336): the last one left, or
// the tab the page was opened over when there is none.
function backLabelFor(entry, fallback) {
  if (!entry) return fallback
  if (entry.detailsAlbumId) return 'Album'
  if (entry.view === 'library' && entry.libraryPage) return entry.libraryPage.kind === 'artist' ? 'Artist' : 'Label'
  if (entry.view === 'tags' && entry.tagsTagId) return 'Tag'
  return albumBackLabel(entry.view)
}

function flattenArtists(albums) {
  return albums.map(a => ({
    ...a,
    artists: (a.artists || []).map(art => typeof art === 'string' ? art : art.name),
  }))
}

import PlaybackBar from './components/PlaybackBar'
import { syncLibrary, QUIET_RETRY_DELAYS_MS } from './librarySync'
import { cachedTracks, peekTracks } from './trackCache'
import { skipGuess } from './lib/skipGuess'
import {
  ArtistPage,
  LabelPage,
  FolderManagerPage,
  DigestView,
  SettingsPage,
  TagsPage,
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
import TagPrompt from './components/tags/TagPrompt'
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
import TagPicker from './components/library/TagPicker'
import AlbumContextMenu from './components/library/AlbumContextMenu'
import { copyAlbumLink } from './lib/albumLink'
import { RotationChooser } from './components/library/RotationMenu'
import { rectOf } from './lib/rect'
import { apiFetch, spotifyRateLimitedUntil as rateLimitedUntilMs, SPOTIFY_REAUTH_EVENT, SPOTIFY_RATE_LIMITED_EVENT, SPOTIFY_UNAVAILABLE_EVENT } from './api'
import { ApiError, errorFromResponse, errorKind, jsonOrThrow } from './errors'
import { notify } from './notices'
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
import ConsentScreen from './components/connect/ConsentScreen'
import { connectedAppsEnabled, isConsentPath } from './lib/connectedApps'
import { useDemoMenu } from './demo/secretMenu'
import DemoMenu from './demo/DemoMenu'
import { tourSteps } from './tour/tourSteps'
import { useHistorySync } from './useHistorySync'
import { clearTourPending, markTourPending, markTourSeen, tourPending, tourRequestedInUrl, tourSeen } from './tour/tourState'
const CACHE_KEY = 'bsi_albums_cache'
// How long the "Spotify isn't responding" banner stays up after the last
// spotify_unavailable answer. Playback polling re-arms it while Spotify is down.
const SPOTIFY_DOWN_BANNER_MS = 30_000
const SAVE_FAILED = 'Try again in a moment.'

const CONTROL_FAILED = "Couldn't reach Spotify. Try again."
const LIBRARY_EMPTY = "Your Spotify library has no saved albums yet. Save some in Spotify and they'll show up here after the next sync."
const EMPTY_OBJECT = {}

async function loadCollectionFoldersMap(session) {
  const res = await apiFetch('/collection-folders', {}, session)
  if (!res.ok) throw new Error('collection-folders failed')
  const data = await res.json()
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
}

export default function App() {
  const [view, setView] = useState('home') // 'home' | 'library' | 'tags' | 'digest' | 'settings' | 'folder-manager'
  // The tag open in the Tags section (#354), or null for its tree.
  const [tagsTagId, setTagsTagId] = useState(null)
  // The screen Manage folders returns to.
  const [folderManagerFrom, setFolderManagerFrom] = useState('library')
  const [albums, setAlbums] = useState([])
  const [collections, setCollections] = useState([])
  // Folders that hold tags (the Library filter tree).
  const [folders, setFolders] = useState([])
  // Map of collectionId -> folderId[] (folder membership), from GET /collection-folders.
  const [collectionFoldersMap, setCollectionFoldersMap] = useState({})
  const [listenCounts, setListenCounts] = useState({})
  const [labelAliases, setLabelAliases] = useState({})
  // Cached label logos from /startup (#425); undefined until it answers.
  const [labelLogoSeed, setLabelLogoSeed] = useState(undefined)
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
  // Consent screen (#453): sign out but stay on it, so signing in again
  // (with another account) comes straight back to it.
  const handleSwitchAccountForConsent = handleLogout
  const sessionRef = useRef(session)
  sessionRef.current = session
  const { state: playback, play, playTrack, pause, previousTrack, nextTrack, setVolume, fetchDevices, seek, transferPlayback } = usePlayback(session)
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
      const startup = await apiFetch('/startup', { background }, sessionRef.current).then(jsonOrThrow).catch(err => {
        startupError = err
        return {}
      })

      setLabelLogoSeed(prev => objectOrNull(startup.label_logos) ?? prev ?? {})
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
      const serverAlbums = startup.library.albums ?? []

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
        (path, options) => apiFetch(path, { ...options, background }, sessionRef.current),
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
  }, [setAlbumCollectionMap])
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
    if (albums.length > 0 && !artistImagesFetched.current) {
      artistImagesFetched.current = true
      apiFetch('/library/artist-images', { background: true }, sessionRef.current)
        .then(jsonOrThrow)
        .then(data => setArtistImages(data.artist_images || {}))
        .catch(() => { artistImagesFetched.current = false })
    }
  }, [albums.length])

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
    fetchLogos: fetchLabelLogos,
  })

  // Fetch artist genres (for the Genres filter) when the Library opens, and
  // again when the library grows (new artists are looked up and cached
  // server-side).
  const artistGenresFetchedFor = useRef(null)
  useEffect(() => {
    if (view !== 'library' || albums.length === 0) return
    if (artistGenresFetchedFor.current === albums.length) return
    artistGenresFetchedFor.current = albums.length
    apiFetch('/library/artist-genres', { background: true }, sessionRef.current)
      .then(jsonOrThrow)
      .then(data => setArtistGenres(data.artist_genres || {}))
      .catch(() => {
        artistGenresFetchedFor.current = null
        setArtistGenres(prev => prev ?? {})
      })
  }, [view, albums.length])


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
    snapshot: () => ({ view, librarySubView, libraryPage, detailsAlbumId, detailsFallback, libraryFilter, search, tagsTagId }),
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
      setTagsTagId(s.tagsTagId ?? null)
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
  // album page is open; a change shows at once and is put back if it fails.
  const fetchRotation = useCallback(() => apiFetch('/metadata/all', {}, sessionRef.current).then(jsonOrThrow), [])
  const saveRotation = useCallback(async (albumId, level) => {
    const res = level
      ? await apiFetch(`/metadata/${albumId}/rotation`, { method: 'PUT', body: JSON.stringify({ rotation: level }) }, sessionRef.current)
      : await apiFetch(`/metadata/${albumId}/rotation`, { method: 'DELETE' }, sessionRef.current)
    if (!res.ok) throw await errorFromResponse(res)
  }, [])
  const { rotationMap, setRotation } = useRotation({
    enabled: albums.length > 0 && (view === 'library' || !!detailsAlbumId || !!albumMenu),
    fetchAll: fetchRotation,
    save: saveRotation,
  })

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
  useHistorySync({ session: serviceType === 'spotify' ? session : null, trackId: playback.track?.service_id ?? null, onLogged: refreshListenCounts })

  const handlePlay = useCallback(async (albumId) => {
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
      return err
    }
  }, [play, pause, serviceType, albums])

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
  // Skips show the guessed new track at once, from the album's track list
  // (#344). Arguments from the caller (a click event) are ignored.
  const skipGuessRef = useRef(null)
  skipGuessRef.current = delta => skipGuess(peekTracks(nowPlayingServiceId), playback.track, delta)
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
      setDevicePickerOpen(false)
      setPendingPlayIntent(null)
      setPickerRestrictedDevice(false)
    }
  }, [pendingPlayIntent, transferPlayback, play, playTrack])

  const handlePlayTrack = useCallback(async (trackUri, contextUri = null) => {
    const err = await playTrack(trackUri, contextUri)
    if (err === 'no_device') {
      setPendingPlayIntent({ type: 'track', trackUri, contextUri })
      setDevicePickerOpen(true)
    }
    return err
  }, [playTrack])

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
  }

  // A tag link anywhere (album page) opens that tag in the Tags section (#354).
  function handleOpenTag(id) {
    navPush()
    closeAlbum()
    setView('tags')
    setTagsTagId(id)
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
          setOnboardingCheckState('ready')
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
  const onEditTags = useStableCallback(handleEditTags)
  // Recent albums to tag along the bottom of Tags (#354). Built here, once
  // per change, so the memoized Tags screen isn't re-rendered for nothing.
  const tagsActive = view === 'tags'
  const tagPrompt = useMemo(
    () => <TagPrompt session={session} active={tagsActive} albumCollectionMap={albumCollectionMap} onEditTags={onEditTags} />,
    [session, tagsActive, albumCollectionMap, onEditTags],
  )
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
    // The Tags tab opens on its tree.
    if (tab === 'tags') setTagsTagId(null)
    setSearch('')
  }, [closeAlbum, navClear])
  // Picking a tag in the Tags section (#354) opens its own page, which Back
  // (or an edge swipe) leaves.
  const pickTag = useCallback(id => {
    navPush()
    setTagsTagId(id)
  }, [navPush])
  const closeTag = useCallback(() => { if (!goBack()) setTagsTagId(null) }, [goBack])
  const tourStepList = useMemo(() => tourSteps({ isMobile }), [isMobile])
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
    setTagPicker(null)
    switchTab('home')
  }, [switchTab])
  const onStartTour = useCallback(() => setTourOpen(true), [])
  // A connected AI app's change was undone in Settings (#453): reload quietly.
  const onLibraryChanged = useCallback(() => { loadDataRef.current() }, [])
  const appReady = hasSession && onboardingCheckState === 'ready' && !albumsLoading
  useEffect(() => {
    // Once for anyone who hasn't seen it (#391), and after the setup wizard.
    // Demo previews only show it after the demo setup wizard, not on every Reset.
    const unseen = !tourSeen() && !(__DEMO_MODE__ && demoActive())
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the tour once the app is up
    if (appReady && (tourPending() || unseen)) setTourOpen(true)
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
    const current = view === 'home' || view === 'digest' || view === 'settings' || view === 'tags' ? view : 'library'
    if (tab !== current) return switchTab(tab)
    const atRoot = view === tab && !detailsAlbumId && nav.depth === 0 && !(tab === 'library' && libraryPage) && !(tab === 'tags' && tagsTagId)
    if (atRoot) {
      scrollToTop(tabStackRef.current?.querySelector(`:scope > [data-tab="${tab}"]`))
      return
    }
    if (nav.bottom?.view === tab && nav.root()) return
    switchTab(tab)
  })
  const manageFolders = useCallback(() => {
    setFolderManagerFrom(view === 'tags' ? 'tags' : 'library')
    setView('folder-manager')
  }, [view])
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

  // Connecting an AI app (#453): the consent screen needs only the Bummer
  // account, not a streaming service, so it comes before onboarding.
  if (connectedAppsEnabled() && isConsentPath()) {
    return <ConsentScreen session={session} onSwitchAccount={handleSwitchAccountForConsent} />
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

  if (onboardingCheckState === 'needs_onboarding' || isSpotifyCallback) {
    return (
      <OnboardingWizard
        session={session}
        reauth={spotifyReauth}
        onComplete={() => {
          // A new user gets the walkthrough once the app opens (#355).
          if (!spotifyReauth) markTourPending()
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
        onPlay={handlePlay}
        onPlayTrack={handlePlayTrack}
        onArtistClick={(name) => { closeAlbum(); handleArtistClick(name) }}
        onLabelClick={(label) => { closeAlbum(); handleLabelClick(label, detailsAlbum) }}
        onOpenCollection={handleOpenTag}
        rotation={rotationMap[detailsAlbumId] ?? null}
        onSetRotation={setRotation}
        onCopyLink={copyAlbumLink}
        onEditTags={onEditTags}
      />
    )
  }

  // The Library (#263): the Albums / Artists / Labels list, or the artist or
  // label page opened from it.
  // The Tags section (#354).
  function renderTags(mobile) {
    return (
      <TagsPage
        isMobile={mobile}
        tree={tagTree}
        albums={albums}
        albumCollectionMap={albumCollectionMap}
        selectedId={tagsTagId}
        onSelect={pickTag}
        onBack={closeTag}
        backLabel={backLabelFor(nav.top, 'Tags')}
        tagsError={!!collectionsError}
        onRetryTags={retryLoadData}
        onCreateTag={onCreateTag}
        onCreateFolder={onCreateFolder}
        onManageFolders={manageFolders}
        onRenameTag={onRenameTag}
        onDeleteTag={onDeleteTag}
        onTreeDrop={onTreeDrop}
        playingId={indicatorAlbumId}
        playbackPaused={!playback.is_playing}
        onOpenAlbum={openAlbum}
        onArtistClick={onArtistClick}
        onEditTags={onEditTags}
        rotationMap={rotationMap}
        footer={tagPrompt}
      />
    )
  }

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
        emptyMessage={LIBRARY_EMPTY}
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
        {showBar && <PageBar title={libraryFilter?.kind === 'tag' ? 'Tag' : 'Library'} backLabel={backLabelFor(nav.top, 'Back')} onBack={closeLibraryPage} />}
        {list}
      </div>
    )
  }

  // Mobile layout
  if (isMobile) {
    const miniBarVisible = playback.track || (!playback.device && !playback.is_playing)
    return (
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
            <TabPane active={view === 'tags'} tabId="tags" className="flex flex-col overflow-hidden">
              {renderTags(true)}
            </TabPane>
            <TabPane active={view === 'digest'} tabId="digest" className="overflow-hidden">
              <DigestView onPlay={onPlay} session={session} onOpenAlbum={openAlbum} active={view === 'digest'} />
            </TabPane>
            <TabPane active={view === 'settings'} tabId="settings" className="relative flex flex-col">
              <SettingsPage onLogout={onLogout} session={session} onStartTour={onStartTour} onLibraryChanged={onLibraryChanged} albums={albums} collections={collections} folders={folders} />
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
                  onClose={() => setView(folderManagerFrom)}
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
          onExpandDrag={expandDrag}
          onExpandEnd={expandEnd}
          onOpenDevicePicker={() => { setDevicePickerOpen(true); setPickerRestrictedDevice(false) }}
        />

        <BottomTabBar
          activeTab={view === 'home' || view === 'digest' || view === 'settings' || view === 'tags' ? view : 'library'}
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
      </div>
    )
  }

  // Desktop layout
  return (
    <div className="app flex flex-col h-[var(--app-height)]">
      {rateLimitNotice}

      <div className="flex-1 flex min-h-0">
      <SideRail
        active={view === 'home' || view === 'digest' || view === 'settings' || view === 'tags' ? view : 'library'}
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
          <TabPane active={view === 'tags'} tabId="tags" className="flex flex-col overflow-hidden">
            {renderTags(false)}
          </TabPane>
          <TabPane active={view === 'digest'} tabId="digest" className="overflow-y-auto pb-20">
            <DigestView onPlay={onPlay} session={session} onOpenAlbum={openAlbum} active={view === 'digest'} />
          </TabPane>
          <TabPane active={view === 'settings'} tabId="settings" className="relative flex flex-col">
            <SettingsPage onLogout={onLogout} session={session} onStartTour={onStartTour} onLibraryChanged={onLibraryChanged} albums={albums} collections={collections} folders={folders} />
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
                onClose={() => setView(folderManagerFrom)}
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
    </div>
  )
}
