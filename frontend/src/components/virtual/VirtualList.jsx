import { useVirtualRows } from '../../hooks/useVirtualRows'

/**
 * A vertical list that only renders the rows near the viewport. Rows can be
 * any height: each is measured once rendered. Scrolls with the nearest
 * scrolling ancestor, so it can sit below a toolbar in the same scroller.
 *
 * restoreKey / resetKey / pinned: see useVirtualRows.
 */
export default function VirtualList({
  items,
  getKey,
  estimateSize,
  renderItem,
  restoreKey = null,
  resetKey = null,
  overscan,
  className = '',
  ...rest
}) {
  const { listRef, rows, paddingTop, paddingBottom, measureRow } = useVirtualRows({
    count: items.length,
    estimateSize: typeof estimateSize === 'function' ? estimateSize : () => estimateSize,
    getItemKey: i => getKey(items[i], i),
    overscan,
    restoreKey,
    resetKey,
  })

  return (
    <div ref={listRef} className={className} style={{ paddingTop, paddingBottom }} {...rest}>
      {rows.map(row => (
        <div key={row.key} data-index={row.index} ref={measureRow}>
          {renderItem(items[row.index], row.index)}
        </div>
      ))}
    </div>
  )
}
