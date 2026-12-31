import { useCallback, useEffect, useRef } from 'react'

// Swipe gestures on the player (#344), the way iOS music apps do them:
// - sideways: the cover tilts a few degrees with the finger, and each px
//   turns it less than the last, so it gets harder to turn but never hits a
//   stop (it can't reach MAX_TILT: #413). Like a record under your hand (a
//   skip almost always stays on the same album, so nothing slides away).
//   Let go past DISTANCE, or after a quick flick, and it skips: left = next,
//   spinning a full turn forward (clockwise); right = previous, a full turn
//   back. Otherwise it turns back upright.
// - up (only when onUpDrag is given, i.e. the docked mini player): reports
//   where the top of the Now Playing sheet should be, so the sheet rises with
//   the finger, then onUpEnd(open) on release: true past DISTANCE or after a
//   flick up, false to drop it back.
// - onSideDrag(dx) / onSideEnd(dir), when given, let the words beside the
//   cover follow a sideways drag (#492): onSideDrag with each move, then
//   onSideEnd(-1) for a skip to next, (+1) for previous, (0) to spring back.
//   onSideEnd comes just before onNext/onPrevious. While a skip spin runs a
//   drag is ignored for the text too, same as the cover.
// - spin: false keeps the cover still (no tilt, no spin) while swipes still
//   skip: the mini player, where only the words slide (Alex, #492). The
//   full-screen player keeps the spin.
// Styling is imperative (no re-render per touchmove). The element gets
// data-own-swipe so other swipe handlers (the left-edge back swipe) leave
// touches that start on it alone. The click a browser may send after a drag
// is swallowed so a swipe never also counts as a tap.
const DISTANCE = 80 // px
const UP_DISTANCE = 100 // px
const FLICK = 0.5 // px per ms
const LOCK = 8 // px of movement before the direction is decided
const MAX_TILT = 15 // deg: a drag tilts toward this but never gets there; the spin comes on release
const DEG_PER_PX = 0.15 // how far the first px of drag turns the cover

// Rubber-band tilt for a drag of dx px: starts at DEG_PER_PX per px and
// slows down the further you go (about 7deg at DISTANCE, 10deg at 200 px).
export function tiltFor(dx) {
  const x = Math.abs(dx)
  return Math.sign(-dx) * MAX_TILT * (1 - 1 / (1 + (x * DEG_PER_PX) / MAX_TILT))
}
const SPIN_MS = 800 // slower than the first 450 (Alex, #413)
const EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)'

// A square turned by deg fits back inside its own outline at this scale.
export function fitScale(deg) {
  const r = (deg * Math.PI) / 180
  return 1 / (Math.abs(Math.cos(r)) + Math.abs(Math.sin(r)))
}

function round(n, places) {
  const f = 10 ** places
  return Math.round(n * f) / f
}

// The cover shrinks to fit as it leaves upright, stays at its smallest
// (the 45deg size) for the rest of the turn, and only grows back over the
// last 45deg before it comes to rest at `rest` (0 or a full turn), so it
// doesn't pulse back to full size at every quarter turn (Alex).
function scaleAt(deg, rest) {
  const nearUpright = Math.abs(deg) <= 45 || Math.abs(deg - rest) <= 45
  return nearUpright ? fitScale(deg) : Math.SQRT1_2
}

function transformAt(deg, rest = 0) {
  const d = round(deg, 2)
  return `rotate(${d}deg) scale(${round(scaleAt(d, rest), 3)})`
}

// The angle last set on the element (0 if none).
function angle(el) {
  const m = /rotate\((-?[\d.]+)deg\)/.exec(el.style.transform || '')
  return m ? Number(m[1]) : 0
}

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

export default function useTrackSwipe(ref, {
  contentRef, onNext, onPrevious, onUpDrag, onUpEnd, onSideDrag, onSideEnd, enabled = true, spin: spinOn = true,
}) {
  const latest = useRef({ onNext, onPrevious, onUpDrag, onUpEnd, onSideDrag, onSideEnd, spinOn })
  useEffect(() => { latest.current = { onNext, onPrevious, onUpDrag, onUpEnd, onSideDrag, onSideEnd, spinOn } })
  const skipRef = useRef(null)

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
      return id
    }
    const clearLater = id => { clearTimeout(id); timers.delete(id) }

    let anim = null
    // The turn under way ({ from, to }), kept until the cover is put back
    // upright, so a skip during a spin can carry on from it (#413).
    let spinning = null
    let restTimer = null

    // Set the cover's angle, shrunk so its turned corners stay inside the
    // square it started as (Alex: keep the old square's outer bounds).
    function set(deg, rest = 0) {
      if (!latest.current.spinOn) return
      const c = content()
      if (c) c.style.transform = transformAt(deg, rest)
    }

    // Where the cover is right now: part way through a running turn, or the
    // angle last set.
    function currentAngle(c) {
      const p = anim && spinning ? anim.effect?.getComputedTiming?.().progress : null
      if (typeof p === 'number') return spinning.from + (spinning.to - spinning.from) * p
      return angle(c)
    }

    // Stop any turn and forget it (a drag takes the cover from here).
    function stop() {
      anim?.cancel()
      anim = null
      spinning = null
      clearLater(restTimer)
      restTimer = null
    }

    // Animate from the current angle to `to` over ms, recomputing the shrink
    // along the way (a CSS transition would only blend the two ends).
    function turn(to, ms = 0) {
      const c = content()
      if (!c || !latest.current.spinOn) return
      const from = currentAngle(c)
      anim?.cancel()
      anim = null
      spinning = { from, to }
      if (!ms || from === to || typeof c.animate !== 'function') { set(to, to); return }
      const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 15))
      const keyframes = Array.from({ length: steps + 1 }, (_, i) => ({ transform: transformAt(from + ((to - from) * i) / steps, to) }))
      set(to, to)
      anim = c.animate(keyframes, { duration: ms, easing: EASE })
      anim.onfinish = () => { anim = null }
    }

    function skip(dir) {
      // dir -1: swiped left (next), +1: swiped right (previous)
      if (dir < 0) latest.current.onNext?.()
      else latest.current.onPrevious?.()
      if (reducedMotion() || !latest.current.spinOn) { stop(); set(0); return }
      // Finish the turn: one full spin, forward for next, back for previous,
      // then rest upright (360deg looks the same as 0deg). A skip during a
      // spin adds another full turn to where that spin was headed and carries
      // on from where the cover is, instead of jumping (#413).
      const base = spinning ? spinning.to : 0
      turn(base + (dir < 0 ? 360 : -360), SPIN_MS)
      clearLater(restTimer)
      restTimer = later(() => { restTimer = null; stop(); set(0) }, SPIN_MS)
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
        // During a skip spin the cover keeps spinning: the drag only counts
        // on release (one more skip, or nothing), so it never jumps (#413).
        if (!restTimer) {
          if (anim || spinning) stop()
          set(tiltFor(dx))
          latest.current.onSideDrag?.(dx)
        }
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
      const dir = d < -DISTANCE || (v < -FLICK && d < 0) ? -1
        : d > DISTANCE || (v > FLICK && d > 0) ? 1 : 0
      if (dir) {
        latest.current.onSideEnd?.(dir)
        skip(dir)
      } else if (!restTimer) {
        latest.current.onSideEnd?.(0)
        turn(0, reducedMotion() ? 0 : 250)
      }
    }

    function cancel() {
      if (g?.mode === 'side' && !restTimer) {
        latest.current.onSideEnd?.(0)
        turn(0, 250)
      }
      if (g?.mode === 'up') latest.current.onUpEnd?.(false)
      g = null
    }

    function click(e) {
      if (!swallowClick) return
      swallowClick = false
      e.stopPropagation()
      e.preventDefault()
    }

    skipRef.current = skip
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
      skipRef.current = null
    }
  }, [ref, contentRef, enabled])

  // spin(+1) / spin(-1): skip forward / back with the same spin, for the
  // Next and Previous buttons. Without the gesture it just skips.
  const spin = useCallback(delta => {
    if (skipRef.current) skipRef.current(delta > 0 ? -1 : 1)
    else if (delta > 0) latest.current.onNext?.()
    else latest.current.onPrevious?.()
  }, [])
  return { spin }
}
