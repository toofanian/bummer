import { useMemo, useState } from 'react'
import { useVirtualRows } from '../../hooks/useVirtualRows'
import { useColumnCount, TILE_GRID_COLUMNS } from '../../hooks/useColumnCount'

/**
 * A grid of tiles that only renders the rows of tiles near the viewport.
 * `rowClassName` lays out one row (e.g. Tailwind grid-cols classes) and
 * `columns` must give the same column count per breakpoint, as
 * [[minViewportWidth, columns], ...] from widest to narrowest.
 */
export default function VirtualGrid({
  items,
  getKey,
  renderItem,
  columns = TILE_GRID_COLUMNS,
  rowClassName,
  estimateRowHeight,
  // Height under a tile, for the default estimate (title, stat line).
  captionHeight = 48,
  restoreKey = null,
  resetKey = null,
  className = '',
  ...rest
}) {
  const cols = useColumnCount(columns)
  const rowCount = Math.ceil(items.length / cols)
  // The list's width is known after mount; until then, the window's.
  const [listEl, setListEl] = useState(null)
  const listWidth = listEl?.clientWidth || null
  const estimate = useMemo(() => {
    if (estimateRowHeight) return () => estimateRowHeight(cols)
    const width = listWidth || (typeof window === 'undefined' ? 1024 : window.innerWidth)
    return () => Math.round(width / cols) + captionHeight
  }, [estimateRowHeight, cols, captionHeight, listWidth])

  const { listRef, listEl: mountedEl, rows, paddingTop, paddingBottom, measureRow } = useVirtualRows({
    count: rowCount,
    estimateSize: estimate,
    // Row keys change with the column count, so rows are re-measured. The
    // row number keeps them unique when an item appears twice (play history).
    getItemKey: i => `${cols}:${i}:${getKey(items[i * cols], i * cols)}`,
    overscan: 3,
    restoreKey: restoreKey ? `${restoreKey}:${cols}` : null,
    resetKey,
  })

  if (mountedEl !== listEl) setListEl(mountedEl)

  return (
    <div ref={listRef} className={className} style={{ paddingTop, paddingBottom }} {...rest}>
      {rows.map(row => {
        const first = row.index * cols
        return (
          <div key={row.key} data-index={row.index} ref={measureRow} className={rowClassName}>
            {items.slice(first, first + cols).map((item, j) => renderItem(item, first + j))}
          </div>
        )
      })}
    </div>
  )
}
