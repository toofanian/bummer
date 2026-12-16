import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * A function that never changes identity but always calls the latest `fn`.
 * Handlers passed to memoized screens use it, so a parent re-render doesn't
 * hand them "new" props and re-render them too (#317). Call it from event
 * handlers and effects, not during render.
 */
export function useStableCallback(fn) {
  const ref = useRef(fn)
  useLayoutEffect(() => { ref.current = fn })
  return useCallback((...args) => ref.current(...args), [])
}
