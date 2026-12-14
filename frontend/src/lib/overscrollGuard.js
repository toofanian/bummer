// Stops the iOS page-level rubber-band bounce (#204).
//
// On iOS the document itself bounces when a drag starts on chrome that does
// not scroll (header, tab strip) or when a scroll pane is already at its edge
// or its content fits. CSS cannot fix this: `overscroll-behavior` on
// html/body stops the bounce but makes the home-screen app size the page
// shorter than the screen (#201). So we cancel only the touchmoves that no
// scroll pane under the finger can use, which are exactly the ones that
// would bounce the page. Every other drag scrolls as normal.

const SCROLLABLE = /^(auto|scroll|overlay)$/

function canScroll(el, axis, delta) {
  const style = getComputedStyle(el)
  if (axis === 'y') {
    if (!SCROLLABLE.test(style.overflowY) || el.scrollHeight <= el.clientHeight) return false
    // Finger moving down (delta > 0) scrolls toward the top.
    if (delta > 0) return el.scrollTop > 0
    return el.scrollTop + el.clientHeight < el.scrollHeight - 1
  }
  if (!SCROLLABLE.test(style.overflowX) || el.scrollWidth <= el.clientWidth) return false
  if (delta > 0) return el.scrollLeft > 0
  return el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function isExempt(el) {
  return el instanceof HTMLInputElement && el.type === 'range'
}

export function installOverscrollGuard(doc = document) {
  let lastX = 0
  let lastY = 0

  function onTouchStart(e) {
    if (e.touches.length !== 1) return
    lastX = e.touches[0].clientX
    lastY = e.touches[0].clientY
  }

  function onTouchMove(e) {
    if (e.touches.length !== 1) return
    const { clientX, clientY } = e.touches[0]
    const dx = clientX - lastX
    const dy = clientY - lastY
    lastX = clientX
    lastY = clientY
    if (dx === 0 && dy === 0) return

    const axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x'
    const delta = axis === 'y' ? dy : dx
    const stop = doc.body
    for (let el = e.target; el && el !== stop && el !== doc.documentElement; el = el.parentElement) {
      if (isExempt(el)) return
      if (canScroll(el, axis, delta)) return
    }
    if (e.cancelable) e.preventDefault()
  }

  const opts = { passive: false }
  doc.addEventListener('touchstart', onTouchStart, opts)
  doc.addEventListener('touchmove', onTouchMove, opts)
  return () => {
    doc.removeEventListener('touchstart', onTouchStart, opts)
    doc.removeEventListener('touchmove', onTouchMove, opts)
  }
}

// True for the home-screen app (iOS sets navigator.standalone; other
// platforms report the manifest's display mode).
export function isStandalone(win = window) {
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator?.standalone === true)
}

// Installs the guard only in the home-screen app; a Safari tab keeps its
// native behavior. Returns an uninstall function either way.
export function guardStandaloneOverscroll(win = window, doc = document) {
  return isStandalone(win) ? installOverscrollGuard(doc) : () => {}
}
