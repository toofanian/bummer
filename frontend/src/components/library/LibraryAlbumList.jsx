import NoCover from '../ui/NoCover'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { useVirtualRows } from '../../hooks/useVirtualRows'
import { albumArtProps, decodeAhead } from '../../lib/albumArt'
import { formatAddedShort, activeColumnFor } from '../../lib/organize'
import { yearOf, plural } from '../../lib/libraryGroups'
import NowPlayingBadge from '../NowPlayingBadge'
import { rotationLabel } from '../../lib/rotation'
import { RotationSymbol, NoRotationSymbol } from './RotationMenu'
import { TagIcon } from '../icons'
import { useLongPress } from '../../hooks/useLongPress'

// Desktop list columns: cover, title/artist, Year, Added, Plays, Rotation
// (#312, when it can be set), Tags. Phone: cover, title/artist, Year, Rotation, Tags.
const columnsFor = (isMobile, rotation) => (isMobile
  ? `40px minmax(0,1fr) 40px ${rotation ? '28px ' : ''}36px`
  : `40px minmax(0,1fr) 52px 92px 48px ${rotation ? '72px ' : ''}64px`)
const ROTATION_COLUMN = { key: 'rotation', label: 'Rotation', align: 'text-center' }
const COLUMN_NAMES = [
  { key: 'year', label: 'Year', align: 'text-left' },
  { key: 'added', label: 'Added', align: 'text-left' },
  { key: 'plays', label: 'Plays', align: 'text-right' },
  { key: 'tags', label: 'Tags', align: 'text-center' },
]

const HEADER_H = 30
const ROW_H = { desktop: 50, phone: 52 }
const GRID_GAP = { desktop: 12, phone: 4 }
const CAPTION_H = 36

function GroupLabel({ group }) {
  if (group.decade != null) {
    return <>{group.decade}<span className="decade-s">s</span></>
  }
  return group.label
}

// Slim one-line divider: group name and count on the left, column names on
// the right, a thin amber rule under it. With no group name (Organize by
// None) only the column names show.
function GroupHeader({ group, isMobile, activeColumn, showColumns, showRotation }) {
  const names = showRotation ? [...COLUMN_NAMES.slice(0, -1), ROTATION_COLUMN, COLUMN_NAMES.at(-1)] : COLUMN_NAMES
  return (
    <div
      data-testid={`library-group-${group.key}`}
      className="grid items-end gap-3 h-[30px] pb-1 border-b border-accent font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dim"
      style={{ gridTemplateColumns: showColumns ? columnsFor(false, showRotation) : '1fr' }}
    >
      <div className="min-w-0 truncate" style={showColumns ? { gridColumn: '1 / 3' } : undefined}>
        {group.label != null && (
          <>
            <span className="text-[13px] text-text tracking-[0.1em]"><GroupLabel group={group} /></span>
            <span className="ml-2.5">{plural(group.albums.length, 'album')}</span>
          </>
        )}
      </div>
      {showColumns && !isMobile && names.map(c => (
        <div key={c.key} className={`${c.align} ${activeColumn === c.key ? 'text-accent' : ''}`}>{c.label}</div>
      ))}
    </div>
  )
}

export function TagBadge({ album, count, onEditTags, className = '' }) {
  return (
    <button
      type="button"
      aria-label={count > 0 ? plural(count, 'tag') : 'Add tag'}
      data-tour="tags"
      title={count > 0 ? plural(count, 'tag') : 'Add tag'}
      className={`group tap-target inline-flex items-center justify-center w-[22px] h-[20px] p-0 rounded-[3px] text-[11px] font-semibold leading-none ${
        count > 0
          ? 'bg-transparent border border-accent text-accent hover:bg-accent/15 hover:border-accent active:bg-transparent active:scale-90'
          : 'bg-transparent border border-transparent text-text-dim hover:text-text hover:bg-transparent hover:border-border active:text-accent active:scale-90'
      } ${className}`}
      onClick={e => { e.stopPropagation(); onEditTags?.(album, e.currentTarget) }}
    >
      {count > 0 ? count : <span data-placeholder="tag" className="flex opacity-40 group-active:opacity-100"><TagIcon size={14} /></span>}
    </button>
  )
}

function Cover({ album, size, isPlaying, playbackPaused, className = '' }) {
  return (
    <div data-tile-cover className={`relative flex-shrink-0${isPlaying ? ' now-playing-art' : ''} ${className}`} style={size ? { width: size, height: size } : undefined}>
      {album.image_url
        ? <img ref={decodeAhead} {...albumArtProps(album.image_url, size || 300, 300)} alt="" className="bg-surface-2 album-cover w-full h-full object-cover block" />
        : <NoCover className="album-cover w-full h-full" />}
      {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-0.5 right-0.5 scale-75 origin-bottom-right" />}
    </div>
  )
}

function Links({ album, onArtistClick, onLabelClick }) {
  const artists = album.artists ?? []
  const parts = artists.map((name, i) => (
    <span key={`a-${name}`}>
      {i > 0 && ', '}
      <span
        role="button"
        tabIndex={-1}
        className="cursor-pointer hover:text-accent hover:underline active:text-accent active:opacity-70"
        onClick={e => { e.stopPropagation(); onArtistClick?.(name) }}
      >{name}</span>
    </span>
  ))
  if (album.label) {
    parts.push(<span key="sep" aria-hidden="true"> · </span>)
    parts.push(
      <span
        key="label"
        role="button"
        tabIndex={-1}
        className="cursor-pointer hover:text-accent hover:underline active:text-accent active:opacity-70"
        onClick={e => { e.stopPropagation(); onLabelClick?.(album.label, album) }}
      >{album.label}</span>,
    )
  }
  return parts
}

// The row's rotation level as a symbol (#312); a click opens the menu to set it.
function RotationCell({ album, level, isMobile, onRotationClick }) {
  const label = rotationLabel(level)
  return (
    <div className="flex justify-center">
      <button
        type="button"
        aria-label={`Rotation: ${label ?? 'none'}`}
        data-tour="rotation"
        aria-haspopup="menu"
        title={label ? `Rotation: ${label}` : 'Set rotation'}
        className={`tap-target inline-flex items-center justify-center w-[22px] h-[20px] p-0 bg-transparent border-none rounded-none hover:bg-transparent hover:text-accent active:text-accent active:scale-90 transition-transform group ${
          isMobile ? 'text-[13px]' : 'text-xs'
        } ${label ? 'text-text' : 'text-text-dim'}`}
        onClick={e => { e.stopPropagation(); onRotationClick?.(album, e.currentTarget) }}
      >
        {label ? <RotationSymbol level={level} size={isMobile ? 17 : 16} /> : <span className="flex opacity-30 group-active:opacity-100"><NoRotationSymbol size={isMobile ? 17 : 16} /></span>}
      </button>
    </div>
  )
}

const AlbumListRow = memo(function AlbumListRow({ album, isMobile, tagCount, plays, isPlaying, playbackPaused, onOpenAlbum, onArtistClick, onLabelClick, onEditTags, onKeyNav, showRotation, rotation, onRotationClick, onTileMenu }) {
  const year = yearOf(album)
  // Long press (or right click) opens the album menu, as on a tile (#348).
  const press = useLongPress(onTileMenu ? el => onTileMenu(album, el) : undefined)
  return (
    <div
      {...press}
      id={`row-album-${album.service_id}`}
      data-testid={`library-row-${album.service_id}`}
      tabIndex={0}
      className={`album-row grid items-center gap-3 select-none [-webkit-touch-callout:none] border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover [&:active:not(:has(button:active))]:bg-selected focus:outline-none focus-visible:bg-selected ${isMobile ? 'h-[52px] px-0' : 'h-[50px] px-1'}${isPlaying ? ' now-playing' : ''}`}
      style={{ gridTemplateColumns: columnsFor(isMobile, showRotation) }}
      onClick={() => onOpenAlbum?.(album.service_id, album)}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); onOpenAlbum?.(album.service_id, album) }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); onKeyNav(e.currentTarget, e.key === 'ArrowDown' ? 1 : -1) }
      }}
    >
      <Cover album={album} size={40} isPlaying={isPlaying} playbackPaused={playbackPaused} />
      <div className="min-w-0 leading-tight">
        <div className={`truncate font-semibold ${isMobile ? 'text-[15px]' : 'text-[13px]'} ${isPlaying ? 'text-accent' : 'text-text'}`}>{album.name}</div>
        <div className={`truncate text-text-dim mt-0.5 ${isMobile ? 'text-[13px]' : 'text-xs'}`}>
          <Links album={album} onArtistClick={onArtistClick} onLabelClick={onLabelClick} />
        </div>
      </div>
      <div data-testid="album-year" className={`tabular-nums text-text-dim ${isMobile ? 'text-[13px] text-right' : 'text-xs'}`}>{year ?? '—'}</div>
      {!isMobile && <div className="tabular-nums text-xs text-text-dim">{formatAddedShort(album.added_at)}</div>}
      {!isMobile && <div data-testid="album-plays" className="tabular-nums text-xs text-text-dim text-right">{plays}</div>}
      {showRotation && <RotationCell album={album} level={rotation} isMobile={isMobile} onRotationClick={onRotationClick} />}
      <div className="flex justify-center">
        <TagBadge album={album} count={tagCount} onEditTags={onEditTags} />
      </div>
    </div>
  )
})

// A tile's rotation symbol over the top right of its cover (#312); a click opens the menu.
function RotationBadge({ album, level, onRotationClick }) {
  const label = rotationLabel(level)
  if (!label) return null
  return (
    <button
      type="button"
      aria-label={`Rotation: ${label}`}
      aria-haspopup="menu"
      title={`Rotation: ${label}`}
      className="absolute top-1 right-1 w-6 h-6 p-0 flex items-center justify-center rounded bg-black/60 text-white border-none hover:bg-black/75"
      onClick={e => { e.stopPropagation(); onRotationClick?.(album, e.currentTarget) }}
    >
      <RotationSymbol level={level} size={16} />
    </button>
  )
}

const AlbumTile = memo(function AlbumTile({ album, isMobile, tagCount, isPlaying, playbackPaused, onOpenAlbum, onArtistClick, onEditTags, rotation, onRotationClick, onTileMenu }) {
  // Long press (or right click) opens the album menu (#348).
  const press = useLongPress(onTileMenu ? el => onTileMenu(album, el) : undefined)
  return (
    <div
      data-testid={`library-tile-${album.service_id}`}
      id={`row-album-${album.service_id}`}
      tabIndex={0}
      className="min-w-0 cursor-pointer group focus:outline-none select-none [-webkit-touch-callout:none]"
      {...press}
      onClick={() => onOpenAlbum?.(album.service_id, album)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onOpenAlbum?.(album.service_id, album) } }}
    >
      <div data-tile-cover className={`relative aspect-square transition-[filter] duration-150 group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-accent${isPlaying ? ' now-playing-art' : ''}`}>
        {album.image_url
          ? <img ref={decodeAhead} {...albumArtProps(album.image_url, isMobile ? '33vw' : '9vw', 300)} alt="" className="bg-surface-2 album-cover w-full h-full object-cover block" />
          : <NoCover name={album.name} className="album-cover w-full h-full" />}
        {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-1.5 left-1.5" />}
        {onRotationClick && <RotationBadge album={album} level={rotation} onRotationClick={onRotationClick} />}
      </div>
      <div className={`pt-1 flex items-center gap-1.5 leading-tight ${isMobile ? 'px-0.5' : ''}`}>
        <div className="flex-1 min-w-0">
          <div className={`truncate font-semibold text-xs ${isPlaying ? 'text-accent' : 'text-text'}`}>{album.name}</div>
          <div className="truncate text-[11px] text-text-dim">
            {(album.artists ?? []).map((name, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <span role="button" tabIndex={-1} className="cursor-pointer hover:text-accent hover:underline active:text-accent active:opacity-70" onClick={e => { e.stopPropagation(); onArtistClick?.(name) }}>{name}</span>
              </span>
            ))}
          </div>
        </div>
        <TagBadge album={album} count={tagCount} onEditTags={onEditTags} className="flex-shrink-0" />
      </div>
    </div>
  )
})

// Desktop grid tiles are the size of a Home tile: about a twelfth of the window.
function gridColumns(width, isMobile) {
  if (isMobile) return 3
  if (!width) return 6
  const target = window.innerWidth / 12 - 8
  return Math.max(2, Math.floor((width + GRID_GAP.desktop) / (target + GRID_GAP.desktop)))
}

/**
 * The Library album list (#263): organized groups as slim dividers, each
 * followed by dense rows (list) or rows of covers (grid). Only rows near the
 * viewport are rendered.
 */
export default function LibraryAlbumList({
  groups,
  mode,
  viewMode,
  isMobile,
  albumCollectionMap = {},
  listenCounts = {},
  playingId = null,
  playbackPaused = false,
  onOpenAlbum,
  onArtistClick,
  onLabelClick,
  onEditTags,
  rotationMap = null,
  onRotationClick,
  onTileMenu,
  resetKey,
  scrollKey,
}) {
  const showRotation = !!onRotationClick
  const [width, setWidth] = useState(0)
  const [el, setEl] = useState(null)
  useEffect(() => {
    if (!el) return undefined
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measures the DOM element
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])

  const grid = viewMode === 'grid'
  const cols = gridColumns(width, isMobile)
  const gap = isMobile ? GRID_GAP.phone : GRID_GAP.desktop
  const activeColumn = activeColumnFor(mode)

  // One flat list of things to render: group dividers, album rows or rows of tiles.
  const items = useMemo(() => {
    const out = []
    for (const group of groups) {
      const titled = group.label != null
      // Phone has no column names, so an untitled group needs no divider.
      if (titled || (!isMobile && !grid)) out.push({ type: 'header', key: `h-${group.key}`, group })
      if (grid) {
        for (let i = 0; i < group.albums.length; i += cols) {
          const chunk = group.albums.slice(i, i + cols)
          out.push({ type: 'tiles', key: `t-${group.key}-${chunk[0].service_id}`, albums: chunk })
        }
      } else {
        for (const album of group.albums) out.push({ type: 'row', key: album.service_id, album })
      }
    }
    return out
  }, [groups, grid, cols, isMobile])

  const tileH = width ? (width - gap * (cols - 1)) / cols + CAPTION_H + gap : 160
  const estimateSize = useCallback(i => {
    const item = items[i]
    if (!item) return ROW_H.desktop
    if (item.type === 'header') return HEADER_H + (grid ? 8 : 0)
    if (item.type === 'tiles') return tileH
    return isMobile ? ROW_H.phone : ROW_H.desktop
  }, [items, grid, tileH, isMobile])
  const getItemKey = useCallback(i => items[i]?.key ?? i, [items])

  const { listRef, items: virtualItems, paddingTop, paddingBottom, measureRow } = useVirtualRows({
    count: items.length,
    estimateSize,
    getItemKey,
    restoreKey: scrollKey,
    resetKey: `${resetKey}:${viewMode}`,
  })

  const setRefs = useCallback(node => { listRef(node); setEl(node) }, [listRef])

  // Arrow keys move between album rows, skipping dividers.
  const onKeyNav = useCallback((current, step) => {
    const rows = [...document.querySelectorAll('[data-testid^="library-row-"]')]
    const next = rows[rows.indexOf(current) + step]
    next?.focus()
    next?.scrollIntoView?.({ block: 'nearest' })
  }, [])

  function renderItem(item) {
    if (item.type === 'header') {
      return (
        <div className={grid ? 'pt-2' : ''}>
          <GroupHeader group={item.group} isMobile={isMobile} activeColumn={activeColumn} showColumns={!isMobile && !grid} showRotation={showRotation} />
        </div>
      )
    }
    if (item.type === 'tiles') {
      return (
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, columnGap: gap, paddingTop: gap }}>
          {item.albums.map(album => (
            <AlbumTile
              key={album.service_id}
              album={album}
              isMobile={isMobile}
              tagCount={(albumCollectionMap[album.service_id] ?? []).length}
              isPlaying={playingId === album.service_id}
              playbackPaused={playbackPaused}
              onOpenAlbum={onOpenAlbum}
              onArtistClick={onArtistClick}
              onEditTags={onEditTags}
              rotation={rotationMap?.[album.service_id] ?? null}
              onRotationClick={onRotationClick}
              onTileMenu={onTileMenu}
            />
          ))}
        </div>
      )
    }
    const { album } = item
    return (
      <AlbumListRow
        album={album}
        isMobile={isMobile}
        tagCount={(albumCollectionMap[album.service_id] ?? []).length}
        plays={listenCounts[album.service_id] || 0}
        isPlaying={playingId === album.service_id}
        playbackPaused={playbackPaused}
        onOpenAlbum={onOpenAlbum}
        onArtistClick={onArtistClick}
        onLabelClick={onLabelClick}
        onEditTags={onEditTags}
        onKeyNav={onKeyNav}
        showRotation={showRotation}
        rotation={rotationMap?.[album.service_id] ?? null}
        onRotationClick={onRotationClick}
        onTileMenu={onTileMenu}
      />
    )
  }

  return (
    <div ref={setRefs} className="relative" style={{ paddingTop, paddingBottom }}>
      {virtualItems.map(row => {
        const item = items[row.index]
        if (!item) return null
        return (
          <div key={row.key} data-index={row.index} ref={row.pinned ? undefined : measureRow}>
            {renderItem(item)}
          </div>
        )
      })}
    </div>
  )
}
