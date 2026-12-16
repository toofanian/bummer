import { useEffect, useRef, useState } from 'react'

// Swipe down to dismiss a full-screen sheet (#324).
// The sheet follows the finger once a drag starts downward with the content
// scrolled to the top. Letting go past DISTANCE, or after a quick flick,
// calls onDismiss; otherwise the sheet springs back. Drags that start on a
// slider, go up (a scroll) or go sideways are left alone.
const DISTANCE = 120 // px
const FLICK = 0.5 // px per ms
const LOCK = 8 // px of movement before the direction is decided

export default function useSwipeDown(ref, { onDismiss, scrollRef, enabled = true }) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const dismissRef = useRef(onDismiss)
  useEffect(() => { dismissRef.current = onDismiss }, [onDismiss])

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return undefined
    let g = null // gesture: { x, y, mode: 'pending' | 'drag' | 'off', lastY, lastT, v }

    function start(e) {
      const t = e.touches[0]
      const onSlider = e.target.closest?.('[role="slider"], input[type="range"]')
      const scrolled = (scrollRef?.current?.scrollTop ?? 0) > 0
      g = { x: t.clientX, y: t.clientY, mode: onSlider || scrolled ? 'off' : 'pending', lastY: t.clientY, lastT: performance.now(), v: 0 }
    }

    function move(e) {
      if (!g || g.mode === 'off') return
      const t = e.touches[0]
      const dx = t.clientX - g.x
      const dy = t.clientY - g.y
      if (g.mode === 'pending') {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { g.mode = 'off'; return }
        g.mode = 'drag'
        setDragging(true)
      }
      const now = performance.now()
      const dt = now - g.lastT
      if (dt > 0) g.v = (t.clientY - g.lastY) / dt
      g.lastY = t.clientY
      g.lastT = now
      if (e.cancelable) e.preventDefault()
      setOffset(Math.max(0, dy))
    }

    function end() {
      if (g?.mode === 'drag') {
        const dy = g.lastY - g.y
        if (dy > DISTANCE || (g.v > FLICK && dy > 0)) dismissRef.current?.()
      }
      g = null
      setDragging(false)
      setOffset(0)
    }

    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [ref, scrollRef, enabled])

  return { offset, dragging }
}
