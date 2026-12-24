// The demo controls are a secret menu: tapping Settings in the tab bar (or
// side rail) five times in quick succession opens them. Nothing in the UI
// hints at it. Demo builds only.

import { useCallback, useRef, useState } from 'react'

export const SECRET_TAPS = 5
// Longest pause between two taps that still counts as one run.
export const SECRET_TAP_GAP_MS = 1000

export function createTapCounter({ taps = SECRET_TAPS, gapMs = SECRET_TAP_GAP_MS, now = Date.now } = {}) {
  let count = 0
  let last = -Infinity
  return function tap() {
    const t = now()
    count = t - last <= gapMs ? count + 1 : 1
    last = t
    if (count < taps) return false
    count = 0
    last = -Infinity
    return true
  }
}

// onTab(tab) is called for every tab bar or side rail press.
export function useDemoMenu({ enabled, now = Date.now } = {}) {
  const [open, setOpen] = useState(false)
  const counter = useRef(null)
  if (counter.current == null) counter.current = createTapCounter({ now })
  const onTab = useCallback(tab => {
    if (!enabled) return
    if (tab !== 'settings') {
      counter.current = createTapCounter({ now })
      setOpen(false)
      return
    }
    if (counter.current()) setOpen(true)
  }, [enabled, now])
  const close = useCallback(() => setOpen(false), [])
  return { open, onTab, close }
}
