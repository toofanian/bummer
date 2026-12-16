import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Swipe left/right on a screen's content to switch its tabs (#326), like iOS:
// the content follows the finger; let go past a third of the width, or flick,
// and it slides out while the next tab slides in from the other side.
// Otherwise it springs back. Phone only (touch events).
//
// Left alone, so other gestures keep working:
// - a gesture that starts vertical (scrolling wins),
// - touches that start at the screen's edge (Safari's back/forward swipe),
// - sliders, text fields, horizontal scrollers and anything marked
//   data-no-tab-swipe,
// - two-finger touches.

const LOCK_DISTANCE = 10 // px moved before deciding horizontal or vertical
const EDGE = 24 // px from either screen edge left to the browser
const COMMIT_FRACTION = 0.3 // of the width
const FLICK_SPEED = 0.5 // px per ms
const FLICK_MIN = 40 // px
const RESIST = 0.3 // drag factor past the first/last tab
const OUT_MS = 160
const IN_MS = 220

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

function hasOwnGesture(target, root) {
  for (let node = target; node && node !== root; node = node.parentElement) {
    if (node.matches?.('input, textarea, select, [contenteditable="true"], [data-no-tab-swipe]')) return true
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflowX = window.getComputedStyle(node).overflowX
      if (overflowX === 'auto' || overflowX === 'scroll') return true
    }
  }
  return false
}

/**
 * Returns a ref for the element that moves: put it on the content area under
 * the tab bar (not the tab bar). Its parent should clip (overflow-hidden).
 */
export function useTabSwipe({ tabs, activeTab, onChange, enabled = true }) {
  const [el, setEl] = useState(null)
  const latest = useRef({ tabs, activeTab, onChange })
  useLayoutEffect(() => {
    latest.current = { tabs, activeTab, onChange }
  })

  useEffect(() => {
    if (!el || !enabled) return
    let drag = null // { x0, y0, t0, axis, dx, width, settling }
    let pending = null // tab switch not made yet while sliding out
    const timers = new Set()
    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); fn() }, ms)
      timers.add(id)
    }

    function place(x, ms = 0) {
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.25, 0.8, 0.3, 1)` : 'none'
      el.style.transform = `translate3d(${x}px, 0, 0)`
    }
    function clear() {
      el.style.transition = ''
      el.style.transform = ''
      el.style.willChange = ''
    }
    function neighbour(dir) {
      const { tabs, activeTab } = latest.current
      const i = tabs.indexOf(activeTab)
      if (i < 0) return null
      return tabs[i + dir] ?? null
    }

    // A new touch while the last swipe is still sliding: finish it at once.
    function settleNow() {
      timers.forEach(clearTimeout)
      timers.clear()
      clear()
      drag = null
      if (pending) {
        const next = pending
        pending = null
        latest.current.onChange(next)
      }
    }

    function onStart(e) {
      if (drag?.settling) settleNow()
      drag = null
      if (e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      if (x < EDGE || x > window.innerWidth - EDGE) return
      if (hasOwnGesture(e.target, el)) return
      drag = { x0: x, y0: y, t0: Date.now(), axis: null, dx: 0, width: el.clientWidth || window.innerWidth }
    }

    function onMove(e) {
      if (!drag || drag.settling) return
      if (e.touches.length !== 1) { drag = null; clear(); return }
      const { clientX: x, clientY: y } = e.touches[0]
      const dx = x - drag.x0
      const dy = y - drag.y0
      if (!drag.axis) {
        if (Math.abs(dx) < LOCK_DISTANCE && Math.abs(dy) < LOCK_DISTANCE) return
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        if (drag.axis === 'y') return
        drag.x0 = x // start following from here, so the content doesn't jump
        el.style.willChange = 'transform'
      }
      if (drag.axis !== 'x') return
      if (e.cancelable) e.preventDefault() // no vertical scroll or page bounce while paging
      const d = x - drag.x0
      const blocked = !neighbour(d < 0 ? 1 : -1)
      drag.dx = d
      place(blocked ? d * RESIST : d)
    }

    function onEnd() {
      if (!drag) return
      const current = drag
      if (current.axis !== 'x') { drag = null; return }
      const dir = current.dx < 0 ? 1 : -1
      const next = neighbour(dir)
      const speed = Math.abs(current.dx) / Math.max(1, Date.now() - current.t0)
      const far = Math.abs(current.dx) > current.width * COMMIT_FRACTION
      const flick = speed > FLICK_SPEED && Math.abs(current.dx) > FLICK_MIN
      if (!next || !(far || flick)) {
        current.settling = true
        place(0, IN_MS)
        later(() => { drag = null; clear() }, IN_MS)
        return
      }
      if (reducedMotion()) {
        drag = null
        clear()
        latest.current.onChange(next)
        return
      }
      current.settling = true
      pending = next
      place(-dir * current.width, OUT_MS)
      later(() => {
        // Off screen on one side: jump to the other side, switch, slide in.
        pending = null
        place(dir * current.width)
        latest.current.onChange(next)
        later(() => {
          place(0, IN_MS)
          later(() => { drag = null; clear() }, IN_MS)
        }, 20)
      }, OUT_MS)
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd, { passive: true })
    el.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
      timers.forEach(clearTimeout)
      clear()
    }
  }, [el, enabled])

  return setEl
}
