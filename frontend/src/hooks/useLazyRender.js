import { useState, useRef, useCallback } from 'react'

// minVisible: reveal at least this many items now (e.g. to bring a row that
// must be scrolled to into the DOM). Items revealed this way stay visible.
// resetKey: back to the first batch only when this changes (default: whenever
// the items array changes). Pass e.g. the sort order so a background refresh
// of the same list (new array) doesn't drop the rows the user scrolled to.
export function useLazyRender(items, batchSize = 30, minVisible = 0, resetKey = items) {
  const [visibleCount, setVisibleCount] = useState(Math.max(batchSize, minVisible))
  const [prevInputs, setPrevInputs] = useState({ resetKey, batchSize })
  const observerRef = useRef(null)

  // Reset to the first batch when the list changes. Done during render, not
  // in a useEffect: an effect also runs after the first commit, and if the
  // IntersectionObserver reports the sentinel before that effect runs (the
  // effect is scheduled asynchronously, so slow devices hit this), the reset
  // throws away the batch the observer just loaded. The observer does not
  // fire again while the sentinel stays visible, so the list gets stuck.
  if (prevInputs.resetKey !== resetKey || prevInputs.batchSize !== batchSize) {
    setPrevInputs({ resetKey, batchSize })
    setVisibleCount(Math.max(batchSize, minVisible))
  } else if (minVisible > visibleCount) {
    setVisibleCount(minVisible)
  }

  const handleIntersect = useCallback((entries) => {
    if (entries[0].isIntersecting) {
      setVisibleCount(prev => Math.min(prev + batchSize, items.length))
    }
  }, [items.length, batchSize])

  // Callback ref: observer connects when sentinel mounts, disconnects when
  // it unmounts. Fixes race condition where tab switches cause visibleCount
  // reset (useEffect) to run after the observer effect, leaving the observer
  // disconnected when the sentinel reappears.
  const sentinelRef = useCallback((node) => {
    if (observerRef.current) {
      observerRef.current.disconnect()
      observerRef.current = null
    }
    if (node) {
      const observer = new IntersectionObserver(handleIntersect, { threshold: 0 })
      observer.observe(node)
      observerRef.current = observer
    }
  }, [handleIntersect])

  const visible = items.slice(0, visibleCount)
  const hasMore = visibleCount < items.length

  return { visible, hasMore, sentinelRef }
}
