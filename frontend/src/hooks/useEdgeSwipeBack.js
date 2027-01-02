import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

// Swipe from the left edge to go back (#342), as in iOS apps. A drag that
// starts within EDGE px of the left edge and heads right moves the screen
// with the finger, with the previous screen (underlay) showing underneath,
// shifted a little left and dimmed. Letting go past 40% of the width, or a
// quick flick right, slides it off and calls onBack; anything else springs
// back.
//
// It only takes a touch that starts at the very edge and moves sideways
// first, so scrolling is untouched, and only while there is somewhere to go
// back to (enabled), so the tab swipe on Home and Digest (#326) never meets
// it. Touches on elements marked data-own-swipe are theirs.
//
// iPhones and iPads have their own edge swipe, in Safari and in a home-screen
// web app, and a page can't switch it off. Both ran at once (#546): iOS slid
// the whole app over its picture of the last screen while this slid the page
// inside it, because iOS only says it went back (popstate) once its swipe ends.
// So on iOS the finger swipe is left to iOS, which goes back through history
// (useNavStack listens for that); the slide-in and Back animations still play.
// If another browser's own swipe does take a drag, this stands down on popstate.
//
// The same motion plays without a finger (#342 follow-up): animateIn() slides
// a newly opened page in from the right over the previous screen, and
// animateBack() slides it out to the right before going back (the Back
// button). Both are skipped when the phone asks for reduced motion.
//
// Returns { ref, animateIn, animateBack }: ref is a callback ref for the
// screen's element (it can mount later than the hook, after the app's
// loading screens).
//
// Everything is set straight on the elements' styles, not through React
// state, so a drag doesn't re-render the app on every frame.

export const EDGE = 28 // px from the left edge where a back swipe can start
const DISTANCE = 0.4 // share of the width past which letting go goes back
const FLICK = 0.5 // px per ms to the right that goes back from anywhere
const PARALLAX = 0.3 // the screen underneath starts this share of the width to the left
const DIM = 0.2 // and this dark
const IN_MS = 280 // a page opening
const OUT_MS = 250 // Back
const HOLD_MS = 120 // the copy stays over the restored screen this long, while it settles
const EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Speed over the last ~100 ms of a drag, in px per ms. One move's speed is
// jittery (touch events can bunch up or land a millisecond apart). Moves that
// all land at once count as very fast.
const SPEED_WINDOW_MS = 100
function endSpeed(samples) {
  const [tEnd, xEnd] = samples[samples.length - 1]
  let anchor = samples[0]
  for (const s of samples) if (s[0] <= tEnd - SPEED_WINDOW_MS) anchor = s
  const dt = tEnd - anchor[0]
  if (dt <= 0) return xEnd > anchor[1] ? Infinity : 0
  return (xEnd - anchor[1]) / dt
}

// iPhone, iPod, or iPad (which may say it's a Mac, but has touch).
export function hasSystemBackSwipe() {
  const nav = typeof navigator === 'undefined' ? null : navigator
  if (!nav) return false
  if (/iP(hone|od|ad)/.test(nav.userAgent || '')) return true
  return /Mac/.test(nav.platform || '') && (nav.maxTouchPoints || 0) > 1
}

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

export default function useEdgeSwipeBack({ onBack, enabled = true, underlay } = {}) {
  const [el, setEl] = useState(null)
  const latest = useRef({ onBack, enabled, underlay })
  // Layout effect: animateIn() runs from the app's layout effect right after
  // a page opens, and must see that render's underlay.
  useLayoutEffect(() => { latest.current = { onBack, enabled, underlay } })
  const ctrl = useRef(null)

  useEffect(() => {
    if (!el) return undefined
    let g = null // { x, y, mode: 'pending' | 'drag' | 'off', dx, lastX, lastT, v, width, samples: [[t, x]] }
    let ghost = null
    let shade = null
    let busy = null // what is sliding: 'in' (a page opening), 'back' (springing back) or 'off' (going back)
    let timers = []

    const later = (fn, ms) => { timers.push(setTimeout(fn, ms)) }

    function paint(dx, width, ms = 0) {
      const t = ms ? `transform ${ms}ms ${EASE}` : ''
      el.style.transition = t
      el.style.transform = `translate3d(${dx}px, 0, 0)`
      const p = width ? clamp(dx / width, 0, 1) : 0
      if (ghost) {
        ghost.style.transition = t
        ghost.style.transform = `translate3d(${-(1 - p) * PARALLAX * width}px, 0, 0)`
      }
      if (shade) {
        shade.style.transition = ms ? `opacity ${ms}ms ${EASE}` : ''
        shade.style.opacity = String((1 - p) * DIM)
      }
    }

    function lift(width) {
      ghost = latest.current.underlay?.() || null
      if (ghost) {
        if (!ghost.isConnected) document.body.appendChild(ghost)
        shade = document.createElement('div')
        Object.assign(shade.style, { position: 'absolute', inset: '0', background: '#000', pointerEvents: 'none', zIndex: '1000' })
        ghost.appendChild(shade)
      }
      Object.assign(el.style, {
        willChange: 'transform',
        zIndex: '1',
        background: 'var(--color-bg)',
        boxShadow: '-6px 0 24px rgb(0 0 0 / 0.35)',
      })
      paint(0, width)
    }

    function settle() {
      for (const k of ['transform', 'transition', 'willChange', 'zIndex', 'background', 'boxShadow']) el.style[k] = ''
    }

    function dropGhost() {
      shade?.remove()
      ghost?.remove()
      if (ghost) ghost.style.zIndex = '0'
      ghost = null
      shade = null
    }

    function springBack(ms) {
      busy = 'back'
      paint(0, g?.width ?? 0, ms)
      later(() => { settle(); dropGhost(); busy = null }, ms)
    }

    function slideOff(width, ms) {
      busy = 'off'
      paint(width, width, ms)
      later(() => {
        const g0 = ghost
        if (g0) {
          // Over the restored screen, still in place, while it settles.
          shade?.remove()
          g0.style.transition = ''
          g0.style.transform = ''
          g0.style.zIndex = '1'
        }
        flushSync(() => { latest.current.onBack?.() })
        settle()
        later(() => { dropGhost(); busy = null }, HOLD_MS)
      }, ms)
    }

    // Ends whatever is sliding at once, in its final place.
    function finishNow() {
      const pending = timers
      timers = []
      pending.forEach(clearTimeout)
      settle()
      dropGhost()
      busy = null
    }

    function widthNow() {
      return el.getBoundingClientRect().width || window.innerWidth
    }

    function animateIn() {
      if (reducedMotion()) return
      if (busy) finishNow()
      g = null
      const width = widthNow()
      lift(width)
      paint(width, width)
      void el.offsetWidth // start from off to the right
      busy = 'in'
      paint(0, width, IN_MS)
      later(() => { settle(); dropGhost(); busy = null }, IN_MS)
    }

    function animateBack() {
      if (!latest.current.enabled || reducedMotion()) return false
      if (busy) finishNow()
      g = null
      const width = widthNow()
      lift(width)
      void el.offsetWidth
      slideOff(width, OUT_MS)
      return true
    }
    ctrl.current = { animateIn, animateBack }

    function start(e) {
      g = null
      if (busy === 'off' || !latest.current.enabled || e.touches.length !== 1) return
      if (hasSystemBackSwipe()) return
      if (e.target.closest?.('[data-own-swipe]')) return
      const t = e.touches[0]
      const r = el.getBoundingClientRect()
      if (t.clientX - r.left > EDGE) return
      // A page still gliding in (or back) can be caught by the finger.
      if (busy) finishNow()
      g = { x: t.clientX, y: t.clientY, mode: 'pending', dx: 0, lastX: t.clientX, lastT: performance.now(), v: 0, width: r.width || window.innerWidth }
      g.samples = [[g.lastT, g.x]]
    }

    function move(e) {
      if (!g || g.mode === 'off') return
      if (e.touches.length !== 1) {
        if (g.mode === 'drag') { springBack(200) }
        g.mode = 'off'
        return
      }
      const t = e.touches[0]
      const dx = t.clientX - g.x
      const dy = t.clientY - g.y
      if (g.mode === 'pending') {
        if (!dx && !dy) return
        // Decided on the first move, before the page starts scrolling.
        if (dx <= 0 || Math.abs(dy) >= dx) { g.mode = 'off'; return }
        g.mode = 'drag'
        lift(g.width)
      }
      if (e.cancelable) e.preventDefault()
      const now = performance.now()
      const dt = now - g.lastT
      if (dt > 0) g.v = (t.clientX - g.lastX) / dt
      g.lastX = t.clientX
      g.lastT = now
      g.samples.push([now, t.clientX])
      if (g.samples.length > 32) g.samples.shift()
      g.dx = Math.max(0, dx)
      paint(g.dx, g.width)
    }

    function end() {
      if (g?.mode === 'drag') {
        const { dx, v, width } = g
        const vEnd = endSpeed(g.samples)
        // A flick: fast over the last moment, and not turning back at the end.
        const go = v > -0.2 && (vEnd > FLICK || (dx > width * DISTANCE && vEnd > -0.2))
        if (go) slideOff(width, Math.round(clamp((width - dx) / Math.max(Math.min(vEnd, 4), 1), 140, 320)))
        else springBack(Math.round(clamp(dx / 1, 140, 280)))
      }
      g = null
    }

    function cancel() {
      if (g?.mode === 'drag') springBack(200)
      g = null
    }

    // The browser went back by itself (Safari's own edge swipe): stand down.
    function onPop() {
      if (g?.mode !== 'drag') return
      g.mode = 'off'
      settle()
      dropGhost()
    }

    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', cancel)
    window.addEventListener('popstate', onPop)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', cancel)
      window.removeEventListener('popstate', onPop)
      ctrl.current = null
      timers.forEach(clearTimeout)
      timers = []
      settle()
      dropGhost()
    }
  }, [el])

  const animateIn = useCallback(() => { ctrl.current?.animateIn() }, [])
  const animateBack = useCallback(() => ctrl.current?.animateBack() ?? false, [])
  return { ref: setEl, animateIn, animateBack }
}
