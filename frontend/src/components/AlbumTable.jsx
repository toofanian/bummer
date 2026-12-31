import { useState, useMemo, useCallback, useRef, useEffect, memo, useLayoutEffect } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { useVirtualRows } from '../hooks/useVirtualRows'
import { useStoredState } from '../hooks/useStoredState'
import MobileAlbumCard, { ArtistLinks } from './MobileAlbumCard'
import NowPlayingBadge from './NowPlayingBadge'
import { albumArtProps, decodeAhead } from '../lib/albumArt'
import { TagBadge } from './library/LibraryAlbumList'
import { useLongPress } from '../hooks/useLongPress'
import { ChevronIcon } from './icons'
import NoCover from './ui/NoCover'
import Spinner from './ui/Spinner'

const EMPTY_ARRAY = []
const DEFAULT_SORT = { key: 'added_at', dir: 'desc' }

const COLUMNS = [
  { key: 'name',        label: 'Album'      },
  { key: 'artists',     label: 'Artist'     },
  { key: 'release_date',label: 'Year',       width: 64  },
  // Same names as the Library list's columns.
  { key: 'added_at',    label: 'Added',      width: 110 },
  { key: 'listens',     label: 'Plays',      width: 80  },
]

function formatYear(dateStr) {
  return dateStr ? dateStr.slice(0, 4) : '—'
}

function formatDateAdded(isoStr) {
  if (!isoStr) return '—'
  return new Date(isoStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

const isSortKey = v => COLUMNS.some(col => col.key === v)
const isSortDir = v => v === 'asc' || v === 'desc'

function sortAlbums(albums, key, direction, listenCounts) {
  return [...albums].sort((a, b) => {
    let aVal, bVal
    if (key === 'artists') {
      aVal = a.artists.join(', ')
      bVal = b.artists.join(', ')
    } else if (key === 'listens') {
      aVal = (listenCounts || {})[a.service_id] || 0
      bVal = (listenCounts || {})[b.service_id] || 0
    } else {
      aVal = a[key] ?? ''
      bVal = b[key] ?? ''
    }
    if (aVal < bVal) return direction === 'asc' ? -1 : 1
    if (aVal > bVal) return direction === 'asc' ? 1 : -1
    return 0
  })
}

// Returns a flat ordered list of { type: 'album'|'track', id: string } for keyboard navigation.
// Track entries are only included for expanded albums that have finished loading.
function buildNavList(sorted, expanded) {
  const list = []
  for (const album of sorted) {
    list.push({ type: 'album', id: `row-album-${album.service_id}` })
    const exp = expanded[album.service_id]
    if (exp && !exp.loading) {
      for (const t of exp.tracks) {
        list.push({ type: 'track', id: `row-track-${t.service_id}` })
      }
    }
  }
  return list
}


const HIGHLIGHT_MS = 2000

const DesktopAlbumRow = memo(function DesktopAlbumRow({ album, isHighlighted, isExpanded, isPlaying, playbackPaused, expandedEntry, playingTrackId, playingTrackName, onPlay, onPlayTrack, onExpand, navigateRow, onEditTags, collectionCount, onArtistClick, listenCount, onOpenAlbum, onAlbumMenu }) {
  // Right click (or long press) opens the album menu (#348).
  const press = useLongPress(onAlbumMenu ? el => onAlbumMenu(album, el) : undefined)
  function handleAlbumKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      navigateRow(`row-album-${album.service_id}`, 'down')
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      navigateRow(`row-album-${album.service_id}`, 'up')
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      if (!isExpanded) onExpand(album.service_id)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (isExpanded) onExpand(album.service_id)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (onOpenAlbum) onOpenAlbum(album.service_id, album)
      else if (onPlay) onPlay(album.service_id)
    } else if (e.key === 'Escape') {
      e.currentTarget.blur()
    }
  }

  return [
    <tr
      key={album.service_id}
      {...press}
      id={`row-album-${album.service_id}`}
      className={`album-row border-b cursor-pointer border-border transition-colors duration-100 hover:bg-hover focus:outline-none focus:bg-selected focus:shadow-[inset_3px_0_0_var(--color-accent)]${isPlaying ? ' now-playing bg-now-playing' : ''}${isHighlighted ? ' focus-highlight' : ''}`}
      tabIndex={0}
      onKeyDown={handleAlbumKeyDown}
      onClick={onOpenAlbum ? () => onOpenAlbum(album.service_id, album) : undefined}
      onDoubleClick={onOpenAlbum ? undefined : () => onPlay && onPlay(album.service_id)}
    >
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle">
        <button
          aria-label={isExpanded ? 'Collapse' : 'Expand'}
          onClick={(e) => { e.stopPropagation(); onExpand(album.service_id) }}
          className="expand-btn tap-target bg-transparent border-none text-text-dim cursor-pointer p-0 transition-colors duration-150 hover:text-text inline-flex items-center"
        >
          <span className={`expand-chevron inline-flex${isExpanded ? ' expanded' : ''}`}><ChevronIcon size={14} /></span>
        </button>
      </td>
      <td className="px-2 py-1.5 align-middle">
        <div data-tile-cover className={`relative w-10 h-10 rounded-sm${isPlaying ? ' now-playing-art' : ''}`}>
          {album.image_url
            ? <img ref={decodeAhead} {...albumArtProps(album.image_url, 40, 300)} alt={album.name} width={40} height={40} className="bg-surface-2 w-10 h-10 rounded-sm object-cover block" />
            : <NoCover className="w-10 h-10 rounded-sm" />
          }
          {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-0.5 right-0.5 scale-75 origin-bottom-right" />}
        </div>
      </td>
      <td className={`px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle${isPlaying ? ' text-accent font-semibold' : ''}`}>{album.name}</td>
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle"><ArtistLinks artists={album.artists} onArtistClick={onArtistClick} /></td>
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle">{formatYear(album.release_date)}</td>
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle">{formatDateAdded(album.added_at)}</td>
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle text-center text-text-dim">{listenCount ?? 0}</td>
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle text-center">
        <div className="flex items-center justify-center gap-2">
        {onEditTags && (
          <TagBadge album={album} count={collectionCount} onEditTags={onEditTags} />
        )}
        </div>
      </td>
    </tr>,
    isExpanded && expandedEntry && (
      <TrackList
        key={`${album.service_id}-tracks`}
        tracks={expandedEntry.tracks}
        loading={expandedEntry.loading}
        onPlayTrack={onPlayTrack}
        albumUri={`spotify:album:${album.service_id}`}
        albumArtists={album.artists}
        playingTrackId={playingTrackId}
        playingTrackName={playingTrackName}
        playbackPaused={playbackPaused}
        navigateRow={navigateRow}
        onCollapseToAlbum={() => {
          onExpand(album.service_id)
          setTimeout(() => document.getElementById(`row-album-${album.service_id}`)?.focus(), 0)
        }}
      />
    ),
  ]
})

function TrackList({ tracks, loading, onPlayTrack, albumUri, albumArtists, playingTrackId, playingTrackName, playbackPaused, navigateRow, onCollapseToAlbum }) {
  const totalColumns = 8
  if (loading) return (
    <tr>
      <td colSpan={totalColumns} className="px-2 py-3 border-b border-border" style={{ paddingLeft: 60 }}><Spinner size={16} /></td>
    </tr>
  )
  // Tracks line up under the album's own columns; no second header row.
  // A track's artists show only where they differ from the album's.
  const albumArtistKey = (albumArtists || []).join(', ')
  return tracks.map(t => {
      const isPlaying = playingTrackId === t.service_id
      const isTrackPlaying = playingTrackName && t.name === playingTrackName

      function handleTrackKeyDown(e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          navigateRow && navigateRow(`row-track-${t.service_id}`, 'down')
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          navigateRow && navigateRow(`row-track-${t.service_id}`, 'up')
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          onCollapseToAlbum && onCollapseToAlbum()
        } else if (e.key === 'Enter') {
          e.preventDefault()
          onPlayTrack && onPlayTrack(`spotify:track:${t.service_id}`, albumUri)
        } else if (e.key === 'Escape') {
          e.currentTarget.blur()
        }
      }

      return (
        <tr
          key={t.track_number}
          id={`row-track-${t.service_id}`}
          className={`track-row text-sm border-b border-border transition-colors duration-100 hover:bg-hover focus:outline-none focus:bg-selected focus:shadow-[inset_3px_0_0_var(--color-accent)]${isTrackPlaying ? ' now-playing bg-now-playing' : ''}`}
          tabIndex={0}
          onKeyDown={handleTrackKeyDown}
          onClick={() => onPlayTrack && onPlayTrack(`spotify:track:${t.service_id}`, albumUri)}
        >
                    <td></td>
          <td className="text-text-dim text-xs text-center">
            {isPlaying || isTrackPlaying ? (
              <NowPlayingBadge paused={playbackPaused} className="scale-75" />
            ) : t.track_number}
          </td>
          <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis">{t.name}</td>
          <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis text-text-dim text-xs">
            {t.artists?.length && t.artists.join(', ') !== albumArtistKey ? t.artists.join(', ') : null}
          </td>
          <td></td>
          <td className="px-2 py-1.5 text-text-dim tabular-nums">{t.duration}</td>
          <td></td>
          <td></td>
        </tr>
      )
  })
}

// Height guesses for rows not rendered yet; rendered rows are measured.
const DESKTOP_ROW = 53
const DESKTOP_TRACK = 33
const MOBILE_CARD = 65
const MOBILE_TRACK = 45

function estimateAlbumHeight(entry, isMobile) {
  const base = isMobile ? MOBILE_CARD : DESKTOP_ROW
  if (!entry) return base
  if (entry.loading) return base + 41
  const tracks = entry.tracks?.length ?? 0
  return isMobile ? base + tracks * MOBILE_TRACK : base + tracks * DESKTOP_TRACK
}

// Absolutely placed at its real offset, so it is off screen and out of the flow.
function pinnedStyle(row, scrollMargin) {
  return { position: 'absolute', top: row.start - scrollMargin, left: 0, right: 0, opacity: 0, pointerEvents: 'none' }
}

export default function AlbumTable({
  albums,
  loading,
  onFetchTracks,
  onPlay,
  onPlayTrack,
  playingId,
  playingTrackId,
  playingTrackName = null,
  playbackPaused = false,
  albumCollectionMap,
  onEditTags,
  onArtistClick,
  listenCounts,
  onOpenAlbum,
  onAlbumMenu,
  focusRequest = null,
  onFocusRequestHandled,
  emptyMessage = 'No albums found.',
  // Remember the scroll position under this key across unmounts.
  scrollKey = null,
  // Scroll back to the top when this changes (e.g. the search text).
  filterKey = '',
  // Where the sort choice is remembered, and the sort before any choice.
  sortStorageKey = 'album_sort',
  defaultSort = DEFAULT_SORT,
}) {
  // Sort choice is remembered across loads (#7).
  const [sortKey, setSortKey] = useStoredState(`${sortStorageKey}_key`, isSortKey, defaultSort.key)
  const [sortDir, setSortDir] = useStoredState(`${sortStorageKey}_dir`, isSortDir, defaultSort.dir)
  const [expanded, setExpanded] = useState({})
  const expandedRef = useRef(expanded)
  useLayoutEffect(() => { expandedRef.current = expanded })
  const isMobile = useIsMobile()

  function handleHeaderClick(key) {
    if (key === sortKey) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDir(key === 'listens' ? 'desc' : 'asc')
    }
  }

  const handleExpand = useCallback(async (albumId) => {
    setExpanded(prev => {
      if (prev[albumId]) {
        const next = { ...prev }
        delete next[albumId]
        return next
      }
      return { ...prev, [albumId]: { tracks: [], loading: true } }
    })
    if (expandedRef.current[albumId]) return
    const tracks = await onFetchTracks(albumId)
    setExpanded(prev => {
      if (!prev[albumId]) return prev
      // null = the track list failed to load (the caller already said so):
      // collapse the row rather than leave a spinner or an empty list.
      if (tracks == null) {
        const next = { ...prev }
        delete next[albumId]
        return next
      }
      return { ...prev, [albumId]: { tracks, loading: false } }
    })
  }, [onFetchTracks])

  const sorted = useMemo(
    () => sortAlbums(albums, sortKey, sortDir, listenCounts),
    [albums, sortKey, sortDir, listenCounts],
  )

  const sortableIds = useMemo(() => sorted.map(a => a.service_id), [sorted])

  // focusRequest ({ id }) asks to scroll to an album and highlight it. A new
  // object re-runs it, even for the same id. It stays pending until the row is
  // in the DOM, so it also works when it arrives before the albums load.
  const [prevFocusRequest, setPrevFocusRequest] = useState(focusRequest)
  const [pendingFocusId, setPendingFocusId] = useState(focusRequest?.id ?? null)
  if (focusRequest !== prevFocusRequest) {
    setPrevFocusRequest(focusRequest)
    setPendingFocusId(focusRequest?.id ?? null)
  }
  const [highlight, setHighlight] = useState(null)
  const focusIndex = pendingFocusId ? sortableIds.indexOf(pendingFocusId) : -1

  // Rows kept mounted while scrolled away: the focused row, so keyboard focus
  // survives scrolling.
  const [focusedId, setFocusedId] = useState(null)
  const pinned = useMemo(() => {
    const i = focusedId ? sortableIds.indexOf(focusedId) : -1
    return i >= 0 ? [i] : []
  }, [focusedId, sortableIds])

  const estimateSize = useCallback(
    i => estimateAlbumHeight(expandedRef.current[sorted[i]?.service_id], isMobile),
    [sorted, isMobile],
  )
  const getItemKey = useCallback(i => sorted[i]?.service_id ?? i, [sorted])
  const {
    listRef, ready, items: virtualItems, rows, paddingTop, paddingBottom, scrollMargin, measureRow, scrollToIndex,
  } = useVirtualRows({
    count: sorted.length,
    estimateSize,
    getItemKey,
    restoreKey: scrollKey,
    resetKey: `${sortKey}:${sortDir}:${filterKey}`,
    pinned,
  })
  const windowKey = rows.length ? `${rows[0].index}-${rows[rows.length - 1].index}` : ''

  const navigateRow = useCallback((currentId, direction) => {
    const navList = buildNavList(sorted, expandedRef.current)
    const idx = navList.findIndex(entry => entry.id === currentId)
    if (idx === -1) return
    const nextIdx = direction === 'down' ? idx + 1 : idx - 1
    if (nextIdx < 0 || nextIdx >= navList.length) return
    const targetId = navList[nextIdx].id
    const el = document.getElementById(targetId)
    if (el) {
      el.focus()
      return
    }
    // Not rendered: bring its album into the window, then focus it.
    let i = nextIdx
    while (i > 0 && navList[i].type !== 'album') i--
    const albumIdx = sorted.findIndex(a => `row-album-${a.service_id}` === navList[i].id)
    if (albumIdx < 0) return
    scrollToIndex(albumIdx, { align: 'center' })
    let tries = 0
    const attempt = () => {
      const target = document.getElementById(targetId)
      if (target) target.focus()
      else if (++tries < 20) requestAnimationFrame(attempt)
    }
    requestAnimationFrame(attempt)
  }, [sorted, scrollToIndex])

  // Scroll to the requested album (it may not be rendered yet), then focus
  // and highlight it once it is.
  const scrolledForRef = useRef(null)
  useEffect(() => {
    if (!pendingFocusId) return
    if (focusIndex === -1) {
      // Keep waiting while the list is empty (still loading); give up otherwise.
      if (sortableIds.length) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- waits on the DOM and the parent; the request is dropped once the list has loaded without it
        setPendingFocusId(null)
        onFocusRequestHandled?.()
      }
      return
    }
    const el = document.getElementById(`row-album-${pendingFocusId}`)
    if (!el) {
      if (ready && scrolledForRef.current !== pendingFocusId) {
        scrolledForRef.current = pendingFocusId
        scrollToIndex(focusIndex, { align: 'center' })
      }
      return
    }
    scrolledForRef.current = null
    el.scrollIntoView({ block: 'center' })
    el.focus?.({ preventScroll: true })
    setHighlight({ id: pendingFocusId })
    setPendingFocusId(null)
    onFocusRequestHandled?.()
  }, [pendingFocusId, focusIndex, sortableIds, windowKey, ready, loading, onFocusRequestHandled, scrollToIndex])

  useEffect(() => {
    if (!highlight) return
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlight])

  if (loading) return <div className="flex justify-center py-10"><Spinner /></div>
  if (!albums.length) return <p className="px-4 py-6 text-sm text-text-dim">{emptyMessage}</p>

  // Keyboard focus: keep the focused row mounted while it is scrolled away.
  function handleFocus(e) {
    const holder = e.target.closest?.('[data-album-id]')
    if (holder) setFocusedId(holder.getAttribute('data-album-id'))
  }
  function handleBlur(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) setFocusedId(null)
  }

  function renderMobileCard(album) {
    const isPlaying = playingId === album.service_id
    const commonProps = {
      album,
      isHighlighted: highlight?.id === album.service_id,
      isPlaying,
      playbackPaused,
      playingTrackName,
      onPlay,
      onEditTags,
      collectionCount: (albumCollectionMap?.[album.service_id] || []).length,
      onArtistClick,
      onOpenAlbum,
      onAlbumMenu,
    }

    return <MobileAlbumCard {...commonProps} />
  }

  function renderDesktopRow(album) {
    const isExpanded = !!expanded[album.service_id]
    const isPlaying = playingId === album.service_id
    const commonProps = {
      album,
      isHighlighted: highlight?.id === album.service_id,
      isExpanded,
      isPlaying,
      playbackPaused,
      expandedEntry: expanded[album.service_id],
      playingTrackId,
      playingTrackName,
      onPlay,
      onPlayTrack,
      onExpand: handleExpand,
      navigateRow,
      onEditTags,
      collectionCount: (albumCollectionMap?.[album.service_id] || []).length,
      onArtistClick,
      listenCount: (listenCounts || {})[album.service_id] || 0,
      onOpenAlbum,
      onAlbumMenu,
    }

    return <DesktopAlbumRow {...commonProps} />
  }

  // Only the albums near the viewport are rendered (#248); padding stands in
  // for the rest. Each album, with its expanded tracks, is one measured block.
  if (isMobile) {
    return (
      <div
        ref={listRef}
        className="album-card-list relative flex flex-col"
        style={{ paddingTop, paddingBottom }}
      >
        {virtualItems.map(row => {
          const album = sorted[row.index]
          return row.pinned ? (
            <div key={row.key} data-album-id={album.service_id} style={pinnedStyle(row, scrollMargin)}>
              {renderMobileCard(album)}
            </div>
          ) : (
            <div key={row.key} data-index={row.index} data-album-id={album.service_id} ref={measureRow}>
              {renderMobileCard(album)}
            </div>
          )
        })}
      </div>
    )
  }

  const columnCount = 8
  const spacer = (height, ref) => (
    <tbody ref={ref} aria-hidden="true">
      <tr><td colSpan={columnCount} style={{ height, padding: 0, border: 0 }} /></tr>
    </tbody>
  )

  return (
    <table
      className="w-full border-collapse relative"
      style={{ tableLayout: 'fixed' }}
      aria-rowcount={sorted.length + 1}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <thead>
        <tr>
          <th className="sticky top-0 z-[2] bg-bg border-b border-border" style={{ width: 36 }}></th>
          <th className="sticky top-0 z-[2] bg-bg border-b border-border" style={{ width: 52 }}></th>
          {COLUMNS.map(col => (
            <th
              key={col.key}
              className={`sticky top-0 z-[2] bg-bg px-2 py-2.5 ${col.key === 'listens' ? 'text-center' : 'text-left'} text-xs font-semibold tracking-wider uppercase text-text-dim border-b border-border select-none whitespace-nowrap cursor-pointer`}
              style={col.width ? { width: col.width } : undefined}
              onClick={() => handleHeaderClick(col.key)}
            >
              {col.label}{sortKey === col.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
            </th>
          ))}
          <th
            className="sticky top-0 z-[2] bg-bg px-2 py-2.5 text-center text-xs font-semibold tracking-wider uppercase text-text-dim border-b border-border select-none whitespace-nowrap"
            style={{ cursor: 'default', width: 120 }}
          >Tags</th>
        </tr>
      </thead>
      {spacer(paddingTop, listRef)}
      {virtualItems.map(row => {
        const album = sorted[row.index]
        return row.pinned ? (
          <tbody key={row.key} data-album-id={album.service_id} style={pinnedStyle(row, scrollMargin)}>
            {renderDesktopRow(album)}
          </tbody>
        ) : (
          <tbody key={row.key} data-index={row.index} data-album-id={album.service_id} ref={measureRow}>
            {renderDesktopRow(album)}
          </tbody>
        )
      })}
      {spacer(paddingBottom)}
    </table>
  )
}
