import { useEffect, useRef } from 'react'

// Swipe gestures on the player (#344), the way iOS music apps do them:
// - sideways: the content (art + title, or the big cover) follows the finger.
//   Let go past DISTANCE, or after a quick flick, and it skips: left = next,
//   right = previous. The content slides out that side and back in from the
//   other. Otherwise it springs back.
// - up (only when onUpDrag is given, i.e. the docked mini player): reports
//   where the top of the Now Playing sheet should be, so the sheet rises with
//   the finger, then onUpEnd(open) on release: true past DISTANCE or after a
//   flick up, false to drop it back.
// Styling is imperative (no re-render per touchmove). The element gets
// data-own-swipe so other swipe handlers (the left-edge back swipe) leave
// touches that start on it alone. The click a browser may send after a drag
// is swallowed so a swipe never also counts as a tap.
const DISTANCE = 80 // px
const UP_DISTANCE = 100 // px
const FLICK = 0.5 // px per ms
const LOCK = 8 // px of movement before the direction is decided
const OUT_MS = 150
const IN_MS = 220

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

export default function useTrackSwipe(ref, { contentRef, onNext, onPrevious, onUpDrag, onUpEnd, enabled = true }) {
  const latest = useRef({ onNext, onPrevious, onUpDrag, onUpEnd })
  useEffect(() => { latest.current = { onNext, onPrevious, onUpDrag, onUpEnd } })

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return undefined
    el.setAttribute('data-own-swipe', '')
    const content = () => contentRef?.current ?? el
    let g = null // { x, y, top, mode: 'pending' | 'side' | 'up' | 'off', last, lastT, v }
    let swallowClick = false
    const timers = new Set()
    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); fn() }, ms)
      timers.add(id)
    }

    function place(x, { ms = 0, ease = 'ease-out', opacity = 1 } = {}) {
      const c = content()
      if (!c) return
      c.style.transition = ms ? `transform ${ms}ms ${ease}, opacity ${ms}ms ${ease}` : 'none'
      c.style.transform = `translateX(${x}px)`
      c.style.opacity = String(opacity)
    }

    function skip(dir) {
      // dir -1: swiped left (next), +1: swiped right (previous)
      if (dir < 0) latest.current.onNext?.()
      else latest.current.onPrevious?.()
      if (reducedMotion()) { place(0); return }
      const w = el.getBoundingClientRect().width || 400
      place(dir * w, { ms: OUT_MS, ease: 'ease-in', opacity: 0 })
      later(() => {
        place(-dir * w * 0.4, { opacity: 0 })
        void content()?.offsetWidth // commit the jump before animating in
        place(0, { ms: IN_MS })
      }, OUT_MS)
    }

    function start(e) {
      const t = e.touches[0]
      const onSlider = e.target.closest?.('[role="slider"], input[type="range"]')
      const now = performance.now()
      g = {
        x: t.clientX, y: t.clientY, top: el.getBoundingClientRect().top,
        mode: onSlider ? 'off' : 'pending', last: 0, lastT: now, v: 0,
      }
    }

    function move(e) {
      if (!g || g.mode === 'off') return
      const t = e.touches[0]
      const dx = t.clientX - g.x
      const dy = t.clientY - g.y
      if (g.mode === 'pending') {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return
        if (Math.abs(dx) > Math.abs(dy)) g.mode = 'side'
        else if (dy < 0 && latest.current.onUpDrag) g.mode = 'up'
        else { g.mode = 'off'; return }
      }
      const d = g.mode === 'side' ? dx : dy
      const now = performance.now()
      const dt = now - g.lastT
      if (dt > 0) g.v = (d - g.last) / dt
      g.last = d
      g.lastT = now
      if (e.cancelable) e.preventDefault()
      if (g.mode === 'side') {
        const w = el.getBoundingClientRect().width || 400
        place(dx, { opacity: Math.max(0.4, 1 - Math.abs(dx) / w) })
      } else {
        latest.current.onUpDrag?.(Math.max(0, g.top + dy))
      }
    }

    function end() {
      if (!g) return
      const { mode, last: d, v } = g
      g = null
      if (mode !== 'side' && mode !== 'up') return
      swallowClick = true
      later(() => { swallowClick = false }, 400)
      if (mode === 'up') {
        latest.current.onUpEnd?.(-d > UP_DISTANCE || (v < -FLICK && d < 0))
        return
      }
      if (d < -DISTANCE || (v < -FLICK && d < 0)) skip(-1)
      else if (d > DISTANCE || (v > FLICK && d > 0)) skip(1)
      else place(0, { ms: reducedMotion() ? 0 : 200 })
    }

    function cancel() {
      if (g?.mode === 'side') place(0, { ms: 200 })
      if (g?.mode === 'up') latest.current.onUpEnd?.(false)
      g = null
    }

    function click(e) {
      if (!swallowClick) return
      swallowClick = false
      e.stopPropagation()
      e.preventDefault()
    }

    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', cancel)
    el.addEventListener('click', click, true)
    return () => {
      el.removeAttribute('data-own-swipe')
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', cancel)
      el.removeEventListener('click', click, true)
      timers.forEach(clearTimeout)
    }
  }, [ref, contentRef, enabled])
}
