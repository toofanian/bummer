import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

// The words beside the mini player's cover follow a sideways swipe, with the
// next or previous song's words waiting just off each side, the way music
// apps do it (#492). The strip holds three panels: previous (one width to the
// left), current, next (one width to the right).
// - drag(dx): the strip follows the finger, up to one panel either way.
// - release(dir, sameSong): -1 slides one width left (the next song lands in
//   place), +1 one width right (the previous one), 0 springs back. sameSong:
//   the song sliding in is the one playing (Previous restarting it), so once
//   in place the strip quietly resets.
// - When the playing song changes (key) during or after a slide, the strip
//   jumps by one width so the new song sits exactly where its panel was, and
//   carries on to rest. A song that was not known (empty panel) slides in from
//   that side once it arrives. No change within WAIT ms: the words come back.
// Styling is imperative; nothing re-renders per move.
const GAP = 16 // px between panels (ml-4 / mr-4 in MiniPlaybackBar)
const SLIDE_MS = 250
const BACK_MS = 200
const WAIT = 4000 // ms to wait for the new song before giving up
const EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)'

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

// Where the strip is now, mid-transition included.
function offsetOf(el) {
  const t = window.getComputedStyle?.(el)?.transform || el.style.transform || ''
  const m = /^matrix\(([^)]+)\)/.exec(t)
  if (m) return Number(m[1].split(',')[4]) || 0
  const tx = /translateX\((-?[\d.]+)px\)/.exec(t)
  return tx ? Number(tx[1]) : 0
}

export default function useSlideText(stripRef, songKey) {
  const keyRef = useRef(songKey)
  const pending = useRef(null) // { dir, fromKey, parked, timer }

  const place = useCallback((x, ms = 0) => {
    const el = stripRef.current
    if (!el) return
    el.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none'
    el.style.transform = `translateX(${Math.round(x)}px)`
  }, [stripRef])

  const clear = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = null
  }, [])

  useEffect(() => clear, [clear])

  // Follows the finger, but no further than one panel: once the next or
  // previous song is in place it stays there (Alex, #492).
  const drag = useCallback(dx => {
    const el = stripRef.current
    if (!el || reducedMotion()) return
    clear()
    const w = el.offsetWidth + GAP
    place(Math.max(-w, Math.min(w, dx)))
  }, [stripRef, clear, place])

  const release = useCallback((dir, sameSong = false) => {
    const el = stripRef.current
    if (!el || reducedMotion()) return
    clear()
    if (!dir) { place(0, BACK_MS); return }
    const p = { dir, fromKey: keyRef.current, parked: false, timer: null }
    pending.current = p
    place(dir * (el.offsetWidth + GAP), SLIDE_MS)
    p.timer = setTimeout(() => {
      if (sameSong) { pending.current = null; place(0); return }
      p.parked = true
      p.timer = setTimeout(() => { pending.current = null; place(0, SLIDE_MS) }, WAIT)
    }, SLIDE_MS)
  }, [stripRef, clear, place])

  useLayoutEffect(() => {
    const changed = keyRef.current !== songKey
    keyRef.current = songKey
    const p = pending.current
    const el = stripRef.current
    if (!changed || !p || !el || p.fromKey === songKey) return
    clear()
    const w = el.offsetWidth + GAP
    // Parked on an empty panel: the new song comes in from that side.
    // Mid-slide: it starts where its panel is right now.
    const from = p.parked ? -p.dir * w : offsetOf(el) - p.dir * w
    place(from)
    void el.offsetWidth // apply the jump before the transition starts
    place(0, Math.max(80, Math.round((SLIDE_MS * Math.abs(from)) / w)))
  }, [songKey, stripRef, clear, place])

  return { drag, release }
}
