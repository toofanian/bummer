// A still copy of a screen, shown under the current one while it is swiped
// away from the left edge (#342), the way iOS shows the previous screen.
//
// The copy is taken when the screen is left (useNavStack's capture): a deep
// clone of its DOM plus the scroll positions of everything scrolled in it,
// which a clone doesn't keep. It has no React behind it, so it is only ever
// a picture: inert, hidden from screen readers, no pointer events. Covers are
// already in the browser's cache, so they show at once.

/**
 * Copies el as it looks now. Returns null without an element.
 */
export function captureGhost(el) {
  if (!el) return null
  const node = el.cloneNode(true)
  const all = el.querySelectorAll('*')
  const scrolls = []
  if (el.scrollTop || el.scrollLeft) scrolls.push([-1, el.scrollTop, el.scrollLeft])
  const values = []
  for (let i = 0; i < all.length; i++) {
    const e = all[i]
    if (e.scrollTop || e.scrollLeft) scrolls.push([i, e.scrollTop, e.scrollLeft])
    if ((e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') && e.value) values.push([i, e.value])
  }
  node.removeAttribute('id')
  node.removeAttribute('data-testid')
  node.querySelectorAll('[id], [data-testid]').forEach(c => {
    c.removeAttribute('id')
    c.removeAttribute('data-testid')
  })
  // The covers are in the cache; lazy loading or async decoding would leave
  // them blank for the first frames of the swipe.
  node.querySelectorAll('img').forEach(img => {
    img.removeAttribute('loading')
    img.setAttribute('decoding', 'sync')
  })
  return { node, scrolls, values }
}

/**
 * Shows the copy exactly over where el is now (fixed, under el), with its
 * scroll positions put back. Returns the shown node.
 */
export function mountGhost(ghost, el) {
  const { node, scrolls, values } = ghost
  const r = el.getBoundingClientRect()
  node.setAttribute('aria-hidden', 'true')
  node.setAttribute('inert', '')
  Object.assign(node.style, {
    position: 'fixed',
    top: `${r.top}px`,
    left: `${r.left}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    margin: '0',
    zIndex: '0',
    pointerEvents: 'none',
    transform: '',
    transition: '',
  })
  document.body.appendChild(node)
  const all = node.querySelectorAll('*')
  for (const [i, top, left] of scrolls) {
    const e = i < 0 ? node : all[i]
    if (!e) continue
    e.scrollTop = top
    e.scrollLeft = left
  }
  for (const [i, v] of values) if (all[i]) all[i].value = v
  return node
}

export function removeGhost(node) {
  node?.remove()
}
