import { useState, useRef, useLayoutEffect, useEffect, useCallback, useMemo } from 'react'
import {
  useVirtualizer,
  defaultRangeExtractor,
  observeWindowRect,
  observeWindowOffset,
  windowScroll,
} from '@tanstack/react-virtual'
import { findScrollParent, isRootScroller, offsetWithin } from '../lib/scrollParent'

// Scroll position and measured row sizes of lists that have unmounted, by
// restoreKey. Kept for the session, so going back to a list (from an artist,
// another Library tab, a collection) lands where you left it.
const savedPositions = new Map()

export function resetSavedScrollPositions() {
  savedPositions.clear()
}

/**
 * Windowed rendering for a list inside a scroll container it doesn't own.
 * Only the rows in (or near) the viewport are in the DOM; the rest are
 * stood in for by padding above and below.
 *
 * Returns:
 *  - listRef: callback ref for the element whose top is where row 0 starts
 *    (the list container, or a spacer for tables). It also finds the scroller.
 *  - rows: the rendered rows, in order, contiguous ({ index, key, start, size })
 *  - pinnedRows: rows outside that range kept mounted via `pinned`; render them
 *    out of the flow (they are off screen)
 *  - items: both, by index, each with `pinned` set; render from this list so a
 *    row keeps its DOM node as it moves in or out of the window
 *  - paddingTop / paddingBottom: space standing in for the rows not rendered
 *  - measureRow: ref for each rendered row element (needs data-index={index})
 *  - scrollToIndex, scrollToTop, virtualizer
 *
 * Options:
 *  - estimateSize(index): best guess of a row's height; rows are measured once
 *    rendered, so guesses only affect the scrollbar until then
 *  - restoreKey: remember the scroll position under this key and restore it on
 *    mount (scrolls to the top when there is nothing saved)
 *  - resetKey: scroll back to the top when it changes (a new sort or search)
 *  - pinned: indexes to keep mounted even when scrolled away (focused row,
 *    the row being dragged)
 */
export function useVirtualRows({
  count,
  estimateSize,
  getItemKey,
  overscan = 8,
  restoreKey = null,
  resetKey = null,
  pinned = null,
  gap = 0,
}) {
  const [listEl, setListEl] = useState(null)
  const listRef = useCallback(node => setListEl(node), [])
  // Found again when the list goes from empty to not: a scroller is easier
  // to tell apart once the content overflows it.
  const hasRows = count > 0
  const scrollEl = useMemo(
    () => (listEl ? findScrollParent(listEl) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listEl, hasRows],
  )
  const isRoot = scrollEl ? isRootScroller(scrollEl) : false
  const [scrollMargin, setScrollMargin] = useState(0)

  const saved = useMemo(
    () => (restoreKey ? savedPositions.get(restoreKey) ?? null : null),
    // Read once per key: later writes are this list's own.
    [restoreKey],
  )

  const pinnedKey = (pinned || []).join(',')
  const rangeRef = useRef({ start: 0, end: -1 })
  const rangeExtractor = useCallback(range => {
    const base = defaultRangeExtractor(range)
    rangeRef.current = base.length
      ? { start: base[0], end: base[base.length - 1] }
      : { start: 0, end: -1 }
    const extra = (pinnedKey ? pinnedKey.split(',').map(Number) : []).filter(
      i => i != null && i >= 0 && i < range.count && (i < rangeRef.current.start || i > rangeRef.current.end),
    )
    if (!extra.length) return base
    return [...new Set([...base, ...extra])].sort((a, b) => a - b)
  // A new function when the pinned rows change, so the range is recomputed.
  }, [pinnedKey])

  const restoreKeyRef = useRef(restoreKey)
  restoreKeyRef.current = restoreKey
  const restoredRef = useRef(false)

  // eslint-disable-next-line react-hooks/incompatible-library -- known: TanStack Virtual returns unmemoizable functions; this app does not run the React Compiler
  const virtualizer = useVirtualizer({
    count,
    estimateSize,
    getItemKey,
    overscan,
    gap,
    scrollMargin,
    rangeExtractor,
    initialMeasurementsCache: saved?.measurements,
    // Render the restored rows on the first pass, not the top ones.
    initialOffset: saved?.offset ?? 0,
    getScrollElement: () => (scrollEl ? (isRoot ? window : scrollEl) : null),
    ...(isRoot ? {
      observeElementRect: observeWindowRect,
      observeElementOffset: observeWindowOffset,
      scrollToFn: windowScroll,
      initialRect: { width: window.innerWidth, height: window.innerHeight },
    } : {}),
    onChange: instance => {
      const key = restoreKeyRef.current
      if (!key || !restoredRef.current) return
      const prev = savedPositions.get(key)
      savedPositions.set(key, {
        offset: instance.scrollOffset ?? 0,
        measurements: prev?.measurements,
      })
    },
  })

  // Where row 0 starts inside the scroller (headers, toolbars above it).
  useLayoutEffect(() => {
    if (!listEl || !scrollEl) return undefined
    const measure = () => {
      const m = Math.round(offsetWithin(listEl, scrollEl))
      setScrollMargin(prev => (prev === m ? prev : m))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // Anything above the list that changes height (another list, a header
    // that wraps) resizes one of the list's ancestors inside the scroller.
    const ro = new ResizeObserver(measure)
    ro.observe(isRoot ? document.body : scrollEl)
    for (let el = listEl.parentElement; el && el !== scrollEl && el !== document.body; el = el.parentElement) {
      ro.observe(el)
    }
    return () => ro.disconnect()
  }, [listEl, scrollEl, isRoot])

  // Restore (or reset) the scroll position once, when the scroller is known.
  useLayoutEffect(() => {
    if (!scrollEl || restoredRef.current) return
    restoredRef.current = true
    if (!restoreKey) return
    const offset = saved?.offset ?? 0
    if (isRoot) window.scrollTo(0, offset)
    else scrollEl.scrollTop = offset
  }, [scrollEl, isRoot, restoreKey, saved])

  // Keep the measured sizes for the next mount of this list.
  useEffect(() => () => {
    const key = restoreKeyRef.current
    if (!key) return
    const prev = savedPositions.get(key)
    savedPositions.set(key, {
      offset: prev?.offset ?? 0,
      measurements: virtualizer.measurementsCache,
    })
  }, [virtualizer])

  const scrollToTop = useCallback(() => {
    if (!scrollEl) return
    if (isRoot) window.scrollTo(0, 0)
    else scrollEl.scrollTop = 0
    virtualizer.scrollToOffset(0)
  }, [scrollEl, isRoot, virtualizer])

  // A new sort or search starts at the top (skip the first render).
  const prevResetKey = useRef(resetKey)
  useLayoutEffect(() => {
    if (prevResetKey.current === resetKey) return
    prevResetKey.current = resetKey
    scrollToTop()
    if (restoreKeyRef.current) savedPositions.delete(restoreKeyRef.current)
  }, [resetKey, scrollToTop])

  // No layout at all (jsdom in tests): every size reads 0, so there is no
  // viewport to window by. Render every row, as before virtualization.
  const noLayout = isRoot && scrollEl.clientHeight === 0
  const all = noLayout
    ? Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: 0, end: 0, size: 0 }))
    : virtualizer.getVirtualItems()
  const { start, end } = noLayout ? { start: 0, end: count - 1 } : rangeRef.current
  const rows = []
  const pinnedRows = []
  for (const item of all) {
    const isPinned = item.index < start || item.index > end
    item.pinned = isPinned
    if (isPinned) pinnedRows.push(item)
    else rows.push(item)
  }
  const total = noLayout ? 0 : virtualizer.getTotalSize()
  const paddingTop = rows.length ? Math.max(0, rows[0].start - scrollMargin) : 0
  const paddingBottom = rows.length
    ? Math.max(0, total - (rows[rows.length - 1].end - scrollMargin))
    : total

  const scrollToIndex = useCallback(
    (index, opts = { align: 'auto' }) => virtualizer.scrollToIndex(index, opts),
    [virtualizer],
  )

  return {
    listRef,
    listEl,
    ready: !!scrollEl,
    rows,
    pinnedRows,
    // rows and pinnedRows together, by index. Render these in one list so a
    // row moving in or out of the window keeps its DOM node (and its focus).
    items: all,
    paddingTop,
    paddingBottom,
    scrollMargin,
    measureRow: virtualizer.measureElement,
    scrollToIndex,
    scrollToTop,
    virtualizer,
  }
}
