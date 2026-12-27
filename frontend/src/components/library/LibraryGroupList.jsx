import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualRows } from '../../hooks/useVirtualRows'
import { albumArtProps, decodeAhead } from '../../lib/albumArt'
import { artistNames, plural } from '../../lib/libraryGroups'
import { fitStrip } from '../../lib/libraryBrowse'
import ArtistProfileImage from '../ArtistProfileImage'
import LabelLogo from '../LabelLogo'

// Desktop list columns: avatar, name/second line, Albums, Plays.
const DESKTOP_COLUMNS = '40px minmax(0,1fr) 72px 56px'
const PHONE_COLUMNS = '40px minmax(0,1fr) 48px'
const HEADER_H = 30
const ROW_H = { desktop: 50, phone: 52 }
const GRID_GAP = { desktop: 12, phone: 4 }
const CAPTION_H = 36

// A label row's logo for Avatar: undefined while `labelLogos` (when given)
// has no answer for it yet. Self-released, Unknown and the like have none.
function rowLogo(row, labelLogos) {
  if (row.kind !== 'label' || (row.groupKind ?? 'label') !== 'label' || labelLogos == null) return null
  return row.key in labelLogos ? labelLogos[row.key] : undefined
}

// `logo` is a label's logo, null for none, or undefined while it isn't known
// yet: a blank tile then, so a cover doesn't show and get swapped (#425).
function Avatar({ row, size, imageUrl, logo }) {
  if (row.kind === 'artist') return <ArtistProfileImage name={row.name} imageUrl={imageUrl} size={size} />
  if (logo) return <LabelLogo logo={logo} size={size} />
  const style = size ? { width: size, height: size } : undefined
  if (logo === undefined) {
    return <div data-testid="label-logo-pending" className="album-cover bg-surface-2 flex-shrink-0 w-full h-full" style={style} />
  }
  return row.cover
    ? <img ref={decodeAhead} {...albumArtProps(row.cover, size || 300, 300)} alt="" className="bg-surface-2 album-cover object-cover block flex-shrink-0 w-full h-full" style={style} />
    : (
      <div className="album-cover bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0 w-full h-full" style={style}>
        {row.name.charAt(0).toUpperCase()}
      </div>
    )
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
          <div />
          <div className={`text-right ${activeColumn === 'plays' ? 'text-accent' : ''}`}>Plays</div>
        </>
      )}
    </div>
  )
}

// Small covers of an artist's albums (the ones that pass the filter), newest
// added first: as many as fit, with room kept for at least MIN_TILES. When
// they run out of room, the last slot shows "+N" for the rest.
const TILE = 32
const TILE_GAP = 3
const MIN_TILES = 3

function stripStyle() {
  return { flex: '1 1 0', minWidth: MIN_TILES * TILE + (MIN_TILES - 1) * TILE_GAP, height: TILE, gap: TILE_GAP }
}

// The strip's width, kept up to date as the row resizes.
function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setWidth(node.clientWidth))
    ro.observe(node)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

function MoreTile({ count, round = false }) {
  return (
    <div
      data-testid="group-albums-more"
      className={`${round ? 'rounded-full' : 'album-cover'} bg-surface-2 flex-shrink-0 flex items-center justify-center text-[11px] font-semibold tabular-nums text-text-dim`}
      style={{ width: TILE, height: TILE }}
    >
      +{count}
    </div>
  )
}

function AlbumStrip({ row, filtered }) {
  const [ref, width] = useWidth()
  const albums = [...row.matching].sort((a, b) => (b.added_at ?? '').localeCompare(a.added_at ?? ''))
  const { shown, more } = fitStrip(albums.length, width, TILE, TILE_GAP)
  const label = filtered ? `${row.matching.length} of ${row.total} albums` : plural(row.total, 'album')
  return (
    <div
      ref={ref}
      data-testid="group-albums"
      aria-label={label}
      title={label}
      className="flex flex-wrap justify-end content-start overflow-hidden"
      style={stripStyle()}
    >
      {albums.slice(0, shown).map(a => (
        a.image_url
          ? <img ref={decodeAhead} key={a.service_id} {...albumArtProps(a.image_url, TILE, 300)} alt="" className="bg-surface-2 album-cover object-cover block flex-shrink-0" style={{ width: TILE, height: TILE }} />
          : <div key={a.service_id} className="album-cover bg-surface-2 flex-shrink-0" style={{ width: TILE, height: TILE }} />
      ))}
      {more > 0 && <MoreTile count={more} />}
    </div>
  )
}

// A label's artists (from the albums that pass the filter), most albums
// first, as small round pictures; same fitting rule (and +N tile) as the
// album strip.
function ArtistStrip({ row, filtered, artistImages }) {
  const [ref, width] = useWidth()
  const counts = new Map()
  for (const a of row.matching) for (const n of artistNames(a)) counts.set(n, (counts.get(n) ?? 0) + 1)
  const names = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b))
  const albumsLabel = filtered ? `${row.matching.length} of ${row.total} albums` : plural(row.total, 'album')
  const label = `${plural(names.length, 'artist')}, ${albumsLabel}`
  const { shown, more } = fitStrip(names.length, width, TILE, TILE_GAP)
  return (
    <div
      ref={ref}
      data-testid="group-albums"
      aria-label={label}
      title={names.join(', ')}
      className="flex flex-wrap justify-end content-start overflow-hidden"
      style={stripStyle()}
    >
      {names.slice(0, shown).map(n => (
        <div key={n} className="flex-shrink-0"><ArtistProfileImage name={n} imageUrl={artistImages[n]} size={TILE} /></div>
      ))}
      {more > 0 && <MoreTile count={more} round />}
    </div>
  )
}

const GroupRow = memo(function GroupRow({ row, isMobile, filtered, imageUrl, logo, artistImages, onOpen }) {
  return (
    <div
      data-testid={`${row.kind}-row-${row.name}`}
      role="button"
      tabIndex={0}
      className={`flex items-center gap-3 border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover active:bg-selected focus:outline-none focus-visible:bg-selected ${isMobile ? 'h-[52px]' : 'h-[50px] px-1'}`}
      onClick={() => onOpen(row)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onOpen(row) } }}
    >
      <div className="w-10 h-10 flex-shrink-0"><Avatar row={row} size={40} imageUrl={imageUrl} logo={logo} /></div>
      <div className="min-w-0 leading-tight" style={{ flex: '0 1 auto' }}>
        <div className={`truncate font-semibold text-text ${isMobile ? 'text-[15px]' : 'text-[13px]'} ${row.groupKind && row.groupKind !== 'label' && row.kind === 'label' ? 'italic' : ''}`}>{row.name}</div>
      </div>
      {row.kind === 'label'
        ? <ArtistStrip row={row} filtered={filtered} artistImages={artistImages} />
        : <AlbumStrip row={row} filtered={filtered} />}
      {!isMobile && <div data-testid="group-plays" className="w-14 flex-shrink-0 tabular-nums text-xs text-text-dim text-right">{row.plays}</div>}
    </div>
  )
})

const GroupTile = memo(function GroupTile({ row, isMobile, filtered, imageUrl, logo, onOpen }) {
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
            ? <img ref={decodeAhead} {...albumArtProps(imageUrl, isMobile ? '33vw' : '9vw', 300)} alt="" className="bg-surface-2 w-full h-full object-cover block" />
            : <div className="w-full h-full bg-surface-2 flex items-center justify-center text-text-dim font-display text-3xl">{row.name.charAt(0).toUpperCase()}</div>)
          : <Avatar row={row} imageUrl={null} logo={logo} />}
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
  labelLogos = null,
  onOpen,
  resetKey,
  scrollKey,
}) {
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
            <GroupTile key={row.key} row={row} isMobile={isMobile} filtered={filtered} imageUrl={artistImages[row.name]} logo={rowLogo(row, labelLogos)} onOpen={onOpen} />
          ))}
        </div>
      )
    }
    return <GroupRow row={item.row} isMobile={isMobile} filtered={filtered} imageUrl={artistImages[item.row.name]} logo={rowLogo(item.row, labelLogos)} artistImages={artistImages} onOpen={onOpen} />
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
