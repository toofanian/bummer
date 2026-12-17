import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStableCallback } from './useStableCallback'

// Back returns to the screen you came from (#336). Every move to a detail
// screen (album, artist, label, a tag's albums) pushes the screen being left,
// with the scroll positions of its scroll panes, and Back pops it. Each push
// also adds a browser history entry, so the browser's back button, a mouse's
// back button and Safari's edge swipe go back the same way.

const KEY = 'bummerNav'

// Scroll panes worth putting back are marked data-nav-scroll="<name>"
// (album and artist/label pages). The tab screens stay mounted (#295) and the
// Library lists remember their own place (useVirtualRows), so they aren't.
export function captureScroll(root = document) {
  const out = {}
  root.querySelectorAll('[data-nav-scroll]').forEach(el => {
    if (el.scrollTop > 0) out[el.dataset.navScroll] = el.scrollTop
  })
  return out
}

// Puts each pane back where it was. A page's content can arrive a moment
// later (an album's tracks load above its details on a phone, and the
// browser's scroll anchoring moves the pane as they do), so it keeps setting
// the position for a while, and stops as soon as the person touches, wheels
// or presses a key. Returns a cancel function.
const INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown']

export function restoreScroll(positions, { root = document, timeout = 1500 } = {}) {
  const entries = Object.entries(positions || {})
  if (!entries.length) return () => {}
  const start = Date.now()
  let frame = null
  let done = false
  const stop = () => {
    done = true
    cancelAnimationFrame(frame)
    INPUT_EVENTS.forEach(t => window.removeEventListener(t, stop, true))
  }
  INPUT_EVENTS.forEach(t => window.addEventListener(t, stop, { capture: true, passive: true }))
  const step = () => {
    if (done) return
    for (const [name, top] of entries) {
      const el = root.querySelector(`[data-nav-scroll="${name}"]`)
      if (el && Math.abs(el.scrollTop - top) >= 1) el.scrollTop = top
    }
    if (Date.now() - start < timeout) frame = requestAnimationFrame(step)
    else stop()
  }
  step()
  return stop
}

const historyDepth = () => {
  try { return window.history.state?.[KEY] ?? 0 } catch { return 0 }
}

/**
 * snapshot(): the current screen, as restore(entry) takes it back.
 * capture(): optional, a picture of the screen being left, kept on its entry
 *   as ghost (the phone's back swipe shows it underneath, #342).
 * Returns:
 *  - push(): remember the current screen before leaving it
 *  - back(): go to the last remembered screen; false when there is none
 *  - root(): straight back to the first screen of the trail (tapping the
 *    tab you are on, #343); false when there is none
 *  - clear(): forget the trail (switching tabs)
 *  - top: the screen Back returns to, or null
 *  - bottom: the first screen of the trail, or null
 */
export function useNavStack({ snapshot, restore, capture }) {
  const [stack, setStack] = useState([])
  const stackRef = useRef(stack)
  const takeSnapshot = useStableCallback(snapshot)
  const restoreEntry = useStableCallback(restore)
  const takePicture = useStableCallback(() => capture?.() ?? null)
  const [scrollTarget, setScrollTarget] = useState(null)

  const commit = useCallback(next => {
    stackRef.current = next
    setStack(next)
  }, [])

  const push = useCallback(() => {
    const next = [...stackRef.current, { ...takeSnapshot(), scroll: captureScroll(), ghost: takePicture() }]
    commit(next)
    try {
      window.history.pushState({ ...(window.history.state || {}), [KEY]: next.length }, '')
    } catch { /* history unavailable: the in-app Back still works */ }
  }, [commit, takeSnapshot, takePicture])

  // Back to the screen at this depth (0 = the first one left).
  const popTo = useCallback(depth => {
    const cur = stackRef.current
    if (depth < 0 || depth >= cur.length) return false
    const entry = cur[depth]
    commit(cur.slice(0, depth))
    restoreEntry(entry)
    setScrollTarget({ positions: entry.scroll })
    return true
  }, [commit, restoreEntry])

  const back = useCallback(() => {
    const depth = stackRef.current.length - 1
    if (depth < 0) return false
    // Step the browser back too, but only over an entry this added, so Back
    // can never leave the app.
    const ours = historyDepth() === depth + 1
    popTo(depth)
    if (ours) window.history.back()
    return true
  }, [popTo])

  const root = useCallback(() => {
    const n = stackRef.current.length
    if (!n) return false
    // Step the browser back over every entry this added, as clear() does.
    const ours = historyDepth() === n
    popTo(0)
    if (ours) window.history.go(-n)
    return true
  }, [popTo])

  const clear = useCallback(() => {
    const n = stackRef.current.length
    if (!n) return
    commit([])
    if (historyDepth() === n) window.history.go(-n)
  }, [commit])

  // The browser's back (or forward) lands on an entry of a given depth; go
  // back to that screen. Entries deeper than the trail (forward, or what
  // clear() is stepping back over) change nothing.
  // The page starts with an empty trail. A reload keeps the history entry's
  // state, so mark it as the bottom again, or Back to it would be ignored.
  useEffect(() => {
    try {
      if (historyDepth() !== 0) window.history.replaceState({ ...window.history.state, [KEY]: 0 }, '')
    } catch { /* history unavailable */ }
  }, [])

  useEffect(() => {
    const onPop = e => { popTo(e.state?.[KEY] ?? 0) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [popTo])

  useLayoutEffect(() => {
    if (!scrollTarget) return undefined
    return restoreScroll(scrollTarget.positions)
  }, [scrollTarget])

  return { push, back, root, clear, top: stack[stack.length - 1] ?? null, bottom: stack[0] ?? null, depth: stack.length }
}
