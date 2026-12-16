import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Swipe left/right on a screen's content to switch its tabs (#326), like an
// iOS pager: the open tab and its neighbours move with the finger, so the
// next tab (already built, see TabPanes) slides in drawn as you drag. Let go
// past a third of the width, or flick, and it finishes the slide and then
// switches the tab; otherwise it springs back.
//
// The ref goes on the TabStack. Its panes need tabId (data-tab) and the
// touch-pan-y class, so the browser keeps vertical scrolling to itself and
// sideways drags come here. Once a drag is sideways, its touchmoves are
// cancelled so the browser starts no scroll or fling of its own (a fling left
// behind eats the next tap). The handler is cheap and browsers stop waiting
// on it once a vertical scroll is under way. Phone only (touch events).
//
// Left alone, so other gestures keep working:
// - a gesture that starts vertical (scrolling wins),
// - touches that start at the screen's edge (Safari's back/forward swipe),
// - sliders, text fields, horizontal scrollers and anything marked
//   data-no-tab-swipe,
// - two-finger touches.

const LOCK_DISTANCE = 8 // px moved before deciding horizontal or vertical
const EDGE = 24 // px from either screen edge left to the browser
const COMMIT_FRACTION = 0.3 // of the width
const FLICK_SPEED = 0.35 // px per ms, over the last 100 ms
const FLICK_MIN = 30 // px
const RESIST = 0.3 // drag factor past the first/last tab
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const MAX_MS = 320
const MIN_MS = 140
const SPRING_MS = 220

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

function hasOwnGesture(target, root) {
  for (let node = target; node && node !== root; node = node.parentElement) {
    if (node.matches?.('input, textarea, select, [contenteditable="true"], [data-no-tab-swipe]')) return true
    if (node.dataset?.tab != null) continue // a pane only scrolls vertically
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflowX = window.getComputedStyle(node).overflowX
      if (overflowX === 'auto' || overflowX === 'scroll') return true
    }
  }
  return false
}

function paneOf(root, id) {
  if (id == null) return null
  for (const child of root.children) if (child.dataset?.tab === id) return child
  return null
}

function setPane(pane, x, ms) {
  if (!pane) return
  pane.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none'
  pane.style.transform = `translate3d(${x}px, 0, 0)`
  pane.style.opacity = '1' // a hidden neighbour shows while it slides
  pane.style.willChange = 'transform'
}

function clearPane(pane) {
  if (!pane) return
  pane.style.transition = ''
  pane.style.transform = ''
  pane.style.opacity = ''
  pane.style.willChange = ''
}

// Moves the drag's panes: the open one by dx, its neighbours beside it.
function place(d, dx, ms = 0) {
  setPane(d.active, dx, ms)
  setPane(d.prev, dx - d.width, ms)
  setPane(d.next, dx + d.width, ms)
}

export function useTabSwipe({ tabs, activeTab, onChange, enabled = true }) {
  const [el, setEl] = useState(null)
  const latest = useRef({ tabs, activeTab, onChange })
  // Panes left moved after a finished swipe, put back once the new tab renders.
  const moved = useRef(null)
  useLayoutEffect(() => {
    latest.current = { tabs, activeTab, onChange }
  })
  // In the same commit as the tab switch, before paint: no frame shows the
  // panes back in place with the old tab still open.
  useLayoutEffect(() => {
    if (!moved.current) return
    moved.current.forEach(clearPane)
    moved.current = null
  }, [activeTab])

  useEffect(() => {
    if (!el || !enabled) return
    let drag = null
    let settling = null // finishes the slide that is playing out, at once
    const timers = new Set()
    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); fn() }, ms)
      timers.add(id)
    }

    function settleNow() {
      if (!settling) return
      const finish = settling
      settling = null
      timers.forEach(clearTimeout)
      timers.clear()
      finish()
    }

    function animate(fn, ms) {
      settling = fn
      later(() => { settling = null; fn() }, ms)
    }

    function switchTo(next, panes) {
      moved.current = panes
      latest.current.onChange(next)
      // If the tab didn't change (the parent kept it), put the panes back.
      later(() => {
        if (moved.current === panes) {
          panes.forEach(clearPane)
          moved.current = null
        }
      }, 100)
    }

    function onStart(e) {
      settleNow()
      drag = null
      if (e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      if (x < EDGE || x > window.innerWidth - EDGE) return
      if (hasOwnGesture(e.target, el)) return
      drag = { x0: x, y0: y, axis: null, dx: 0, samples: [] }
    }

    function begin(d) {
      const { tabs, activeTab } = latest.current
      const i = tabs.indexOf(activeTab)
      d.width = el.clientWidth || window.innerWidth
      d.prevId = i > 0 ? tabs[i - 1] : null
      d.nextId = i >= 0 && i < tabs.length - 1 ? tabs[i + 1] : null
      d.active = paneOf(el, activeTab)
      d.prev = paneOf(el, d.prevId)
      d.next = paneOf(el, d.nextId)
    }

    function onMove(e) {
      if (!drag) return
      if (e.touches.length !== 1) {
        if (drag.axis === 'x') [drag.active, drag.prev, drag.next].forEach(clearPane)
        drag = null
        return
      }
      const { clientX: x, clientY: y } = e.touches[0]
      if (!drag.axis) {
        const dx = x - drag.x0
        const dy = y - drag.y0
        if (Math.abs(dx) < LOCK_DISTANCE && Math.abs(dy) < LOCK_DISTANCE) return
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        if (drag.axis === 'y') return
        drag.x0 = x // follow from here, so nothing jumps
        begin(drag)
      }
      if (drag.axis !== 'x') return
      if (e.cancelable) e.preventDefault()
      const d = x - drag.x0
      const hasNeighbour = d < 0 ? !!drag.nextId : !!drag.prevId
      drag.dx = hasNeighbour ? d : d * RESIST
      const now = Date.now()
      drag.samples.push({ x, t: now })
      while (drag.samples.length > 2 && now - drag.samples[0].t > 100) drag.samples.shift()
      place(drag, drag.dx)
    }

    function onEnd() {
      const d = drag
      drag = null
      if (!d || d.axis !== 'x') return
      const first = d.samples[0]
      const last = d.samples[d.samples.length - 1]
      const velocity = first && last && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0
      const dir = d.dx < 0 ? 1 : -1 // 1: towards the next tab
      const nextId = dir === 1 ? d.nextId : d.prevId
      const far = Math.abs(d.dx) > d.width * COMMIT_FRACTION
      const flick = Math.abs(velocity) > FLICK_SPEED && Math.sign(velocity) === -dir && Math.abs(d.dx) > FLICK_MIN
      const panes = [d.active, d.prev, d.next].filter(Boolean)
      const motion = !reducedMotion()

      if (!nextId || !(far || flick)) {
        if (!motion) { panes.forEach(clearPane); return }
        place(d, 0, SPRING_MS)
        animate(() => panes.forEach(clearPane), SPRING_MS)
        return
      }
      if (!motion) { switchTo(nextId, panes); return }
      const remaining = d.width - Math.abs(d.dx)
      const ms = Math.round(Math.min(MAX_MS, Math.max(MIN_MS, (remaining / d.width) * MAX_MS)))
      place(d, -dir * d.width, ms)
      animate(() => switchTo(nextId, panes), ms)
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
      for (const child of el.children) clearPane(child)
    }
  }, [el, enabled])

  return setEl
}
