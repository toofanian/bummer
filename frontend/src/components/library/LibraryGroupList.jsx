import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { useVirtualRows } from '../../hooks/useVirtualRows'
import { albumArtProps } from '../../lib/albumArt'
import { plural } from '../../lib/libraryGroups'
import ArtistProfileImage from '../ArtistProfileImage'

// Desktop list columns: avatar, name/second line, Albums, Plays.
const DESKTOP_COLUMNS = '40px minmax(0,1fr) 72px 56px'
const PHONE_COLUMNS = '40px minmax(0,1fr) 48px'
const HEADER_H = 30
const ROW_H = { desktop: 50, phone: 52 }
const GRID_GAP = { desktop: 12, phone: 4 }
const CAPTION_H = 36
const SUB_MAX = 3

function subLine(names) {
  if (names.length <= SUB_MAX) return names.join(' · ')
  return `${names.slice(0, SUB_MAX).join(' · ')} +${names.length - SUB_MAX}`
}

function Avatar({ row, size, imageUrl }) {
  if (row.kind === 'artist') return <ArtistProfileImage name={row.name} imageUrl={imageUrl} size={size} />
  const style = size ? { width: size, height: size } : undefined
  return row.cover
    ? <img {...albumArtProps(row.cover, size || 300)} loading="lazy" decoding="async" alt="" className="album-cover object-cover block flex-shrink-0 w-full h-full" style={style} />
    : (
      <div className="album-cover bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0 w-full h-full" style={style}>
        {row.name.charAt(0).toUpperCase()}
      </div>
    )
}

function count(row, filtered) {
  return filtered ? `${row.matching.length} / ${row.total}` : String(row.total)
}

function GroupHeader({ group, noun, isMobile, activeColumn, showColumns }) {
  return (
    <div
      data-testid={`library-group-${group.key}`}
      className="grid items-end gap-3 h-[30px] pb-1 border-b border-accent font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dim"
      style={{ gridTemplateColumns: showColumns ? DESKTOP_COLUMNS : '1fr' }}
    >
      <div className="min-w-0 truncate" style={showColumns ? { gridColumn: '1 / 3' } : undefined}>
        {group.label != null && <span className="text-[13px] text-text tracking-[0.1em] mr-2.5">{group.label}</span>}
        <span>{plural(group.rows.length, noun)}</span>
      </div>
      {showColumns && !isMobile && (
        <>
          <div className="text-right">Albums</div>
          <div className={`text-right ${activeColumn === 'plays' ? 'text-accent' : ''}`}>Plays</div>
        </>
      )}
    </div>
  )
}

const GroupRow = memo(function GroupRow({ row, isMobile, filtered, imageUrl, onOpen }) {
  return (
    <div
      data-testid={`${row.kind}-row-${row.name}`}
      role="button"
      tabIndex={0}
      className={`grid items-center gap-3 border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover focus:outline-none focus-visible:bg-selected ${isMobile ? 'h-[52px] active:bg-selected' : 'h-[50px] px-1'}`}
      style={{ gridTemplateColumns: isMobile ? PHONE_COLUMNS : DESKTOP_COLUMNS }}
      onClick={() => onOpen(row)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onOpen(row) } }}
    >
      <div className="w-10 h-10"><Avatar row={row} size={40} imageUrl={imageUrl} /></div>
      <div className="min-w-0 leading-tight">
        <div className={`truncate font-semibold text-text ${isMobile ? 'text-[15px]' : 'text-[13px]'} ${row.groupKind && row.groupKind !== 'label' && row.kind === 'label' ? 'italic' : ''}`}>{row.name}</div>
        {row.sub.length > 0 && (
          <div className={`truncate text-text-dim mt-0.5 ${isMobile ? 'text-[13px]' : 'text-xs'}`}>{subLine(row.sub)}</div>
        )}
      </div>
      <div data-testid="group-albums" className="tabular-nums text-xs text-text-dim text-right">{count(row, filtered)}</div>
      {!isMobile && <div data-testid="group-plays" className="tabular-nums text-xs text-text-dim text-right">{row.plays}</div>}
    </div>
  )
})

const GroupTile = memo(function GroupTile({ row, isMobile, filtered, imageUrl, onOpen }) {
  return (
    <div
      data-testid={`${row.kind}-tile-${row.name}`}
      role="button"
      tabIndex={0}
      className="min-w-0 cursor-pointer group focus:outline-none"
      onClick={() => onOpen(row)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onOpen(row) } }}
    >
      <div className={`aspect-square overflow-hidden transition-[filter] duration-150 group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-accent ${row.kind === 'artist' ? 'rounded-full' : ''}`}>
        {row.kind === 'artist'
          ? (imageUrl
            ? <img {...albumArtProps(imageUrl, isMobile ? '33vw' : '9vw')} loading="lazy" decoding="async" alt="" className="w-full h-full object-cover block" />
            : <div className="w-full h-full bg-surface-2 flex items-center justify-center text-text-dim font-display text-3xl">{row.name.charAt(0).toUpperCase()}</div>)
          : <Avatar row={row} imageUrl={null} />}
      </div>
      <div className={`pt-1 leading-tight ${row.kind === 'artist' ? 'text-center' : ''} ${isMobile ? 'px-0.5' : ''}`}>
        <div className="truncate font-semibold text-xs text-text">{row.name}</div>
        <div className="truncate text-[11px] text-text-dim">{plural(filtered ? row.matching.length : row.total, 'album')}</div>
      </div>
    </div>
  )
})

function gridColumns(width, isMobile) {
  if (isMobile) return 3
  if (!width) return 6
  const target = window.innerWidth / 12 - 8
  return Math.max(2, Math.floor((width + GRID_GAP.desktop) / (target + GRID_GAP.desktop)))
}

/**
 * Artists or Labels in the Library (#263): letter / month / plays dividers
 * with dense rows or a grid. Album counts read "matching / total" while a
 * filter is on. Only rows near the viewport are rendered.
 */
export default function LibraryGroupList({
  groups,
  kind,
  mode,
  viewMode,
  isMobile,
  filtered,
  artistImages = {},
  onOpen,
  resetKey,
  scrollKey,
}) {
  const [width, setWidth] = useState(0)
  const [el, setEl] = useState(null)
  useEffect(() => {
    if (!el) return undefined
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])

  const grid = viewMode === 'grid'
  const cols = gridColumns(width, isMobile)
  const gap = isMobile ? GRID_GAP.phone : GRID_GAP.desktop
  const noun = kind === 'artist' ? 'artist' : 'label'

  const items = useMemo(() => {
    const out = []
    for (const group of groups) {
      // Phone and grid have no column names, so an untitled group needs no divider.
      if (group.label != null || (!isMobile && !grid)) out.push({ type: 'header', key: `h-${group.key}`, group })
      if (grid) {
        for (let i = 0; i < group.rows.length; i += cols) {
          const chunk = group.rows.slice(i, i + cols)
          out.push({ type: 'tiles', key: `t-${group.key}-${chunk[0].key}`, rows: chunk })
        }
      } else {
        for (const row of group.rows) out.push({ type: 'row', key: `r-${group.key}-${row.key}`, row })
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

  function renderItem(item) {
    if (item.type === 'header') {
      return (
        <div className={grid ? 'pt-2' : ''}>
          <GroupHeader group={item.group} noun={noun} isMobile={isMobile} activeColumn={mode === 'plays' ? 'plays' : null} showColumns={!isMobile && !grid} />
        </div>
      )
    }
    if (item.type === 'tiles') {
      return (
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, columnGap: gap, paddingTop: gap }}>
          {item.rows.map(row => (
            <GroupTile key={row.key} row={row} isMobile={isMobile} filtered={filtered} imageUrl={artistImages[row.name]} onOpen={onOpen} />
          ))}
        </div>
      )
    }
    return <GroupRow row={item.row} isMobile={isMobile} filtered={filtered} imageUrl={artistImages[item.row.name]} onOpen={onOpen} />
  }

  return (
    <div ref={setRefs} className="relative" style={{ paddingTop, paddingBottom }}>
      {virtualItems.map(vrow => {
        const item = items[vrow.index]
        if (!item) return null
        return (
          <div key={vrow.key} data-index={vrow.index} ref={vrow.pinned ? undefined : measureRow}>
            {renderItem(item)}
          </div>
        )
      })}
    </div>
  )
}
