// Phone (#557): a scroll the finger starts puts the keyboard away, on any
// screen or sheet, so only the content moves. The typed text stays. Library
// search did this first (#471).
//
// Only touch drags count: iOS scrolling a focused field into view fires no
// touchmove. A tap that barely moves, or a drag that starts on the field
// itself (moving the caret), keeps the keyboard.

const MOVE_SLOP_PX = 10
const NOT_TEXT = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image', 'hidden'])

function isTextField(el) {
  if (!el || el.nodeType !== 1) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA') return true
  return tag === 'INPUT' && !NOT_TEXT.has((el.getAttribute('type') || 'text').toLowerCase())
}

export function enableKeyboardDrop(doc = document) {
  let start = null

  const onStart = e => {
    const t = e.touches?.[0]
    start = t ? { x: t.clientX, y: t.clientY, target: e.target } : null
  }
  const onMove = e => {
    if (!start) return
    const field = doc.activeElement
    if (!isTextField(field)) return
    if (field.contains(start.target)) return
    const t = e.touches?.[0]
    if (!t) return
    if (Math.abs(t.clientX - start.x) < MOVE_SLOP_PX && Math.abs(t.clientY - start.y) < MOVE_SLOP_PX) return
    start = null
    field.blur()
  }
  const onEnd = () => {
    start = null
  }

  const opts = { capture: true, passive: true }
  doc.addEventListener('touchstart', onStart, opts)
  doc.addEventListener('touchmove', onMove, opts)
  doc.addEventListener('touchend', onEnd, opts)
  doc.addEventListener('touchcancel', onEnd, opts)
  return () => {
    doc.removeEventListener('touchstart', onStart, opts)
    doc.removeEventListener('touchmove', onMove, opts)
    doc.removeEventListener('touchend', onEnd, opts)
    doc.removeEventListener('touchcancel', onEnd, opts)
  }
}
