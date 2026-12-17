import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Swipe left/right between a screen's tabs on the phone (#326). The panes sit
// side by side in a sideways scroller with scroll snapping (TabStack paged),
// so the swipe is the phone's own scrolling: the finger tracking, momentum,
// rubber band at the ends and the settle onto a page are all native, and
// vertical scrolling inside a pane is untouched. This hook only keeps that
// scroller and the open tab in step:
// - when a swipe comes to rest on another page, that tab opens (onChange);
// - when the tab changes otherwise (a tap on the tab bar), it scrolls there;
// - it stays on the open page when the width changes;
// - while it scrolls, it sets --tab-pos (a fractional tab index) on the
//   stack's parent, which the TabBar beside it uses to slide its underline
//   with the finger.
//
// The ref goes on the TabStack.

const SETTLE_MS = 120 // no scroll for this long counts as at rest

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

function setTabPos(el, pos) {
  el.parentElement?.style.setProperty('--tab-pos', String(Math.round(pos * 1000) / 1000))
}

function scrollToX(el, left, smooth) {
  if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' })
  else el.scrollLeft = left
}

export function useScrollPager({ tabs, activeTab, onChange, enabled = true }) {
  const [el, setEl] = useState(null)
  const latest = useRef({ tabs, activeTab, onChange })
  // The tab that a swipe just opened: already scrolled to, nothing to do.
  const fromSwipe = useRef(null)
  const placed = useRef(false)
  const touching = useRef(false)

  useLayoutEffect(() => {
    latest.current = { tabs, activeTab, onChange }
  })

  // Scroll to the open tab: at once the first time, smoothly after a tap.
  useLayoutEffect(() => {
    if (!el || !enabled) return
    if (fromSwipe.current === activeTab) {
      fromSwipe.current = null
      return
    }
    const i = tabs.indexOf(activeTab)
    const w = el.clientWidth
    if (i < 0 || !w || touching.current) return
    const left = i * w
    const first = !placed.current
    placed.current = true
    if (first) setTabPos(el, i)
    if (Math.abs(el.scrollLeft - left) < 2) return
    scrollToX(el, left, !first && !reducedMotion())
  }, [el, enabled, activeTab, tabs])

  useEffect(() => {
    if (!el || !enabled) return
    let timer = null

    function settled() {
      clearTimeout(timer)
      timer = null
      if (touching.current) return // still held: not at rest yet
      const { tabs, activeTab, onChange } = latest.current
      const w = el.clientWidth
      if (!w) return
      const id = tabs[Math.round(el.scrollLeft / w)]
      if (id == null || id === activeTab) return
      fromSwipe.current = id
      onChange(id)
    }
    function onScroll() {
      if (el.clientWidth) setTabPos(el, el.scrollLeft / el.clientWidth)
      clearTimeout(timer)
      timer = setTimeout(settled, SETTLE_MS)
    }
    function onTouchStart() {
      touching.current = true
    }
    function onTouchEnd(e) {
      if (e.touches?.length) return
      touching.current = false
      onScroll() // momentum may follow; settle once it stops
    }
    // Keep the open page in view when the width changes (rotation).
    const ro = new ResizeObserver(() => {
      const { tabs, activeTab } = latest.current
      const i = tabs.indexOf(activeTab)
      if (i >= 0 && el.clientWidth) {
        el.scrollLeft = i * el.clientWidth
        setTabPos(el, i)
      }
    })
    ro.observe(el)

    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', settled, { passive: true })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      clearTimeout(timer)
      ro.disconnect()
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', settled)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
      el.parentElement?.style.removeProperty('--tab-pos')
    }
  }, [el, enabled])

  return setEl
}
