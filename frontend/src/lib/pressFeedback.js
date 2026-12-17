// Press feedback (#287, #338). Pressed elements get a data-pressed attribute,
// which the shared rule in tailwind.css and Tailwind's active: variant style.
//
// Not CSS :active: on iPhone, :active lands the moment a finger touches the
// screen, before Safari knows the touch is a scroll, so every scroll that
// started on a tile or row flashed it. Here a touch only shows as pressed once
// it has held still for PRESS_DELAY_MS (as iOS's own lists do); a scroll or a
// move cancels it before it shows, and a quick tap still flashes briefly.
// A mouse press shows at once.

export const PRESS_DELAY_MS = 90
export const TAP_FLASH_MS = 120
const MOVE_SLOP_PX = 10
// A touch this soon after a scroll is a finger stopping momentum, not a tap.
const SCROLL_QUIET_MS = 120

export function enablePressFeedback(doc = document) {
  let marked = []
  let timer = null
  let start = null
  let lastScroll = -Infinity

  const release = () => {
    for (const el of marked) el.removeAttribute('data-pressed')
    marked = []
  }
  const press = target => {
    release()
    for (let el = target; el && el.nodeType === 1 && el !== doc.documentElement; el = el.parentElement) {
      el.setAttribute('data-pressed', '')
      marked.push(el)
    }
  }
  const clearTimer = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const cancel = () => {
    clearTimer()
    start = null
    release()
  }

  const onDown = e => {
    cancel()
    if (!e.isPrimary || e.button > 0) return
    const touch = e.pointerType !== 'mouse'
    if (touch && Date.now() - lastScroll < SCROLL_QUIET_MS) return
    start = { target: e.target, x: e.clientX, y: e.clientY, touch }
    if (!touch) { press(e.target); return }
    timer = setTimeout(() => {
      timer = null
      if (start) press(start.target)
    }, PRESS_DELAY_MS)
  }
  const onMove = e => {
    if (!start?.touch || !e.isPrimary) return
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_SLOP_PX) cancel()
  }
  const onUp = e => {
    if (!start || !e.isPrimary) return
    const quickTap = timer !== null
    const target = start.target
    clearTimer()
    start = null
    if (!quickTap) { release(); return }
    press(target)
    const flashed = marked
    setTimeout(() => { if (marked === flashed) release() }, TAP_FLASH_MS)
  }
  const onScroll = () => {
    lastScroll = Date.now()
    if (start?.touch || (marked.length && !start)) cancel()
  }

  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', cancel],
    ['scroll', onScroll],
  ]
  // Capture, so a scroll in any pane counts and no handler can stop it.
  for (const [type, fn] of listeners) doc.addEventListener(type, fn, { capture: true, passive: true })
  const onHide = () => cancel()
  doc.defaultView?.addEventListener('blur', onHide)

  return () => {
    cancel()
    for (const [type, fn] of listeners) doc.removeEventListener(type, fn, { capture: true })
    doc.defaultView?.removeEventListener('blur', onHide)
  }
}
