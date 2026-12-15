import { useState, useMemo, useCallback, useRef, useEffect, memo } from 'react'
import { DndContext, DragOverlay, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useIsMobile } from '../hooks/useIsMobile'
import { useVirtualRows } from '../hooks/useVirtualRows'
import { useStoredState } from '../hooks/useStoredState'
import MobileAlbumCard, { ArtistLinks } from './MobileAlbumCard'
import NowPlayingBadge from './NowPlayingBadge'
import { albumArtProps } from '../lib/albumArt'

const EMPTY_ARRAY = []
const DEFAULT_SORT = { key: 'added_at', dir: 'desc' }

const COLUMNS = [
  { key: 'name',        label: 'Album'      },
  { key: 'artists',     label: 'Artist'     },
  { key: 'release_date',label: 'Year',       width: 64  },
  { key: 'added_at',    label: 'Date Added', width: 110 },
  { key: 'listens',     label: 'Listens',    width: 80  },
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

const DesktopAlbumRow = memo(function DesktopAlbumRow({ album, isHighlighted, isExpanded, isPlaying, playbackPaused, expandedEntry, playingTrackId, playingTrackName, onPlay, onPlayTrack, onExpand, navigateRow, dragHandleProps, sortableRef, sortableStyle, isSelected, onToggleSelect, collectionCount, onArtistClick, listenCount, onOpenAlbum }) {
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
      ref={sortableRef}
      style={sortableStyle}
      id={`row-album-${album.service_id}`}
      className={`album-row border-b cursor-pointer border-border transition-colors duration-100 hover:bg-hover focus:outline-none focus:bg-selected focus:shadow-[inset_3px_0_0_var(--color-accent)]${isPlaying ? ' now-playing bg-now-playing' : ''}${isHighlighted ? ' focus-highlight' : ''}`}
      tabIndex={0}
      onKeyDown={handleAlbumKeyDown}
      onClick={onOpenAlbum ? () => onOpenAlbum(album.service_id, album) : undefined}
      onDoubleClick={onOpenAlbum ? undefined : () => onPlay && onPlay(album.service_id)}
    >
      {dragHandleProps && (
        <td className="px-1 py-1.5 align-middle">
          <button
            aria-label="Drag to reorder"
            className="drag-handle bg-transparent border-none text-text-dim cursor-grab p-0 text-lg touch-none"
            onClick={(e) => e.stopPropagation()}
            {...dragHandleProps}
          >⠿</button>
        </td>
      )}
      <td className="px-2 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis align-middle">
        <button
          aria-label={isExpanded ? 'Collapse' : 'Expand'}
          onClick={(e) => { e.stopPropagation(); onExpand(album.service_id) }}
          className="expand-btn bg-transparent border-none text-text-dim cursor-pointer p-0 transition-colors duration-150 hover:text-text"
          style={{ fontSize: 20 }}
        >
          <span className={`expand-chevron${isExpanded ? ' expanded' : ''}`}>▸</span>
        </button>
      </td>
      <td className="px-2 py-1.5 align-middle">
        <div className={`relative w-10 h-10 rounded-sm${isPlaying ? ' now-playing-art' : ''}`}>
          {album.image_url
            ? <img {...albumArtProps(album.image_url, 40)} loading="lazy" decoding="async" alt={album.name} width={40} height={40} className="w-10 h-10 rounded-sm object-cover block" />
            : <img src={null} alt="No cover" width={40} height={40} className="w-10 h-10 rounded-sm object-cover block" style={{ background: '#333' }} />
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
        {onToggleSelect && (
          <button
            className={`bg-transparent border cursor-pointer w-[22px] h-[22px] rounded-full text-xs font-semibold flex items-center justify-center p-0${isSelected ? ' text-accent border-accent bg-surface-2' : collectionCount > 0 ? ' bg-surface-2 border-accent text-accent' : ' border-transparent text-text-dim'}`}
            aria-label={isSelected ? 'Selected' : collectionCount > 0 ? `${collectionCount} collections` : 'Add to collection'}
            onClick={(e) => { e.stopPropagation(); onToggleSelect(album.service_id) }}
          >
            {isSelected ? '✓' : collectionCount > 0 ? collectionCount : '+'}
          </button>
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
        playingTrackId={playingTrackId}
        playingTrackName={playingTrackName}
        playbackPaused={playbackPaused}
        navigateRow={navigateRow}
        hasHandleColumn={!!dragHandleProps}
        onCollapseToAlbum={() => {
          onExpand(album.service_id)
          setTimeout(() => document.getElementById(`row-album-${album.service_id}`)?.focus(), 0)
        }}
      />
    ),
  ]
})

function TrackList({ tracks, loading, onPlayTrack, albumUri, playingTrackId, playingTrackName, playbackPaused, navigateRow, onCollapseToAlbum, hasHandleColumn }) {
  const totalColumns = hasHandleColumn ? 9 : 8
  if (loading) return (
    <tr>
      <td colSpan={totalColumns} className="px-2 py-2 text-text-dim" style={{ paddingLeft: 60 }}>Loading tracks…</td>
    </tr>
  )
  return [
    <tr key="track-header" className="text-xs text-text-dim border-b border-border">
      {hasHandleColumn && <td></td>}
      <td></td>
      <td className="text-xs text-text-dim text-center">#</td>
      <td>Name</td>
      <td>Artists</td>
      <td></td>
      <td className="text-text-dim">Duration</td>
      <td></td>
      <td></td>
    </tr>,
    ...tracks.map(t => {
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
          {hasHandleColumn && <td></td>}
          <td></td>
          <td className="text-text-dim text-xs text-center">
            {isPlaying || isTrackPlaying ? (
              <NowPlayingBadge paused={playbackPaused} className="scale-75" />
            ) : t.track_number}
          </td>
          <td>{t.name}</td>
          <td className="text-text-dim text-xs">{t.artists?.join(', ')}</td>
          <td></td>
          <td className="text-text-dim">{t.duration}</td>
          <td></td>
          <td></td>
        </tr>
      )
    }),
  ]
}

function SortableAlbumRow({ album, ...rest }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: album.service_id })
  // The row stays as a placeholder; DragOverlay draws the one under the pointer.
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : undefined }
  return (
    <DesktopAlbumRow
      album={album}
      sortableRef={setNodeRef}
      sortableStyle={style}
      dragHandleProps={{ ...attributes, ...listeners }}
      {...rest}
    />
  )
}

function SortableMobileCard({ album, ...rest }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: album.service_id })
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : undefined }
  return (
    <MobileAlbumCard
      album={album}
      sortableRef={setNodeRef}
      sortableStyle={style}
      dragHandleProps={{ ...attributes, ...listeners }}
      {...rest}
    />
  )
}

// What follows the pointer while an album is dragged in a collection. The row
// itself can scroll out of the rendered window mid-drag, so it can't be that.
function DragPreview({ album }) {
  return (
    <div className="flex items-center gap-3 px-3 py-1.5 bg-surface border border-accent rounded shadow-lg cursor-grabbing max-w-md">
      {album.image_url
        ? <img {...albumArtProps(album.image_url, 40)} alt="" width={40} height={40} className="w-10 h-10 rounded-sm object-cover flex-shrink-0" />
        : <div className="w-10 h-10 rounded-sm bg-surface-2 flex-shrink-0" />}
      <div className="min-w-0">
        <div className="text-sm font-semibold text-text truncate">{album.name}</div>
        <div className="text-xs text-text-dim truncate">{album.artists.join(', ')}</div>
      </div>
    </div>
  )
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
  return isMobile ? base + tracks * MOBILE_TRACK : base + 30 + tracks * DESKTOP_TRACK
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
  reorderable = false,
  onReorder,
  selectedIds,
  onToggleSelect,
  onArtistClick,
  listenCounts,
  onOpenAlbum,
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
  expandedRef.current = expanded
  const isMobile = useIsMobile()

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor),
  )

  function handleHeaderClick(key) {
    if (reorderable) return // no sorting in reorderable mode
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
    () => reorderable ? albums : sortAlbums(albums, sortKey, sortDir, listenCounts),
    [albums, sortKey, sortDir, reorderable, listenCounts],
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

  // Rows kept mounted while scrolled away: the focused row (so keyboard focus
  // survives scrolling) and the row being dragged.
  const [focusedId, setFocusedId] = useState(null)
  const [activeDragId, setActiveDragId] = useState(null)
  const pinned = useMemo(() => {
    const ids = [focusedId, activeDragId].filter(Boolean)
    return ids.map(id => sortableIds.indexOf(id)).filter(i => i >= 0)
  }, [focusedId, activeDragId, sortableIds])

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
    resetKey: reorderable ? null : `${sortKey}:${sortDir}:${filterKey}`,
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

  if (loading) return <p>Loading...</p>
  if (!albums.length) return <p className="px-4 py-6 text-sm text-text-dim">{emptyMessage}</p>

  const handleDragStart = (event) => setActiveDragId(event.active.id)
  const handleDragCancel = () => setActiveDragId(null)
  function handleDragEnd(event) {
    setActiveDragId(null)
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = sortableIds.indexOf(active.id)
    const newIndex = sortableIds.indexOf(over.id)
    const newOrder = arrayMove(sortableIds, oldIndex, newIndex)
    onReorder?.(newOrder)
  }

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
      isSelected: selectedIds?.has(album.service_id),
      onToggleSelect,
      collectionCount: (albumCollectionMap?.[album.service_id] || []).length,
      onArtistClick,
      onOpenAlbum,
    }

    if (reorderable) {
      return <SortableMobileCard {...commonProps} />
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
      isSelected: selectedIds?.has(album.service_id),
      onToggleSelect,
      collectionCount: (albumCollectionMap?.[album.service_id] || []).length,
      onArtistClick,
      listenCount: (listenCounts || {})[album.service_id] || 0,
      onOpenAlbum,
    }

    if (reorderable) {
      return <SortableAlbumRow {...commonProps} />
    }
    return <DesktopAlbumRow {...commonProps} />
  }

  const activeAlbum = activeDragId ? sorted.find(a => a.service_id === activeDragId) : null
  function withDnd(content) {
    if (!reorderable) return content
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
          {content}
        </SortableContext>
        <DragOverlay>{activeAlbum ? <DragPreview album={activeAlbum} /> : null}</DragOverlay>
      </DndContext>
    )
  }

  // Only the albums near the viewport are rendered (#248); padding stands in
  // for the rest. Each album, with its expanded tracks, is one measured block.
  if (isMobile) {
    return withDnd(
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
      </div>,
    )
  }

  const columnCount = reorderable ? 9 : 8
  const spacer = (height, ref) => (
    <tbody ref={ref} aria-hidden="true">
      <tr><td colSpan={columnCount} style={{ height, padding: 0, border: 0 }} /></tr>
    </tbody>
  )

  return withDnd(
    <table
      className="w-full border-collapse relative"
      style={{ tableLayout: 'fixed' }}
      aria-rowcount={sorted.length + 1}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <thead>
        <tr>
          {reorderable && <th className="sticky top-0 z-[2] bg-bg border-b border-border" style={{ width: 36 }}></th>}
          <th className="sticky top-0 z-[2] bg-bg border-b border-border" style={{ width: 36 }}></th>
          <th className="sticky top-0 z-[2] bg-bg border-b border-border" style={{ width: 52 }}></th>
          {COLUMNS.map(col => (
            <th
              key={col.key}
              className={`sticky top-0 z-[2] bg-bg px-2 py-2.5 text-left text-xs font-semibold tracking-wider uppercase text-text-dim border-b border-border select-none whitespace-nowrap${reorderable ? '' : ' cursor-pointer'}`}
              style={col.width ? { width: col.width } : undefined}
              onClick={() => handleHeaderClick(col.key)}
            >
              {col.label}{!reorderable && sortKey === col.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
            </th>
          ))}
          <th
            className="sticky top-0 z-[2] bg-bg px-2 py-2.5 text-center text-xs font-semibold tracking-wider uppercase text-text-dim border-b border-border select-none whitespace-nowrap"
            style={{ cursor: 'default', width: 120 }}
          >Collections</th>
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
    </table>,
  )
}
