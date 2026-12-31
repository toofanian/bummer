// Where the walkthrough's spotlight and card go on screen (#355).

export const PAD = 6 // spotlight around the target
const MARGIN = 12 // card to the screen edge
export const CARD_WIDTH = 340

function onScreen(r) {
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 &&
    r.left < window.innerWidth && r.top < window.innerHeight
}

// The target's box on screen: the first match that is on screen (tab panes
// sit side by side, most of them off screen), or with `union` all of them.
// Clipped to the screen. null when nothing matches on screen.
export function findTargetRect(selector, union = false) {
  if (!selector) return null
  const rects = [...document.querySelectorAll(selector)]
    .map(el => el.getBoundingClientRect())
    .filter(onScreen)
  if (rects.length === 0) return null
  const picked = union ? rects : [rects[0]]
  const left = Math.max(0, Math.min(...picked.map(r => r.left)))
  const top = Math.max(0, Math.min(...picked.map(r => r.top)))
  const right = Math.min(window.innerWidth, Math.max(...picked.map(r => r.right)))
  const bottom = Math.min(window.innerHeight, Math.max(...picked.map(r => r.bottom)))
  return { left, top, width: right - left, height: bottom - top, right, bottom }
}

// The lit box: the target plus a little room, kept inside the screen so its
// ring shows in full against the screen edges.
export function spotlightBox(rect, view) {
  const left = Math.max(2, rect.left - PAD)
  const top = Math.max(2, rect.top - PAD)
  const right = Math.min(view.width - 2, rect.right + PAD)
  const bottom = Math.min(view.height - 2, rect.bottom + PAD)
  return { left, top, width: right - left, height: bottom - top }
}

// The card keeps one left edge and width for the whole tour, so its buttons
// never jump sideways; it moves up and down with the spotlight and its
// height fits each step's text (#391). Desktop: the right-hand column.
// Phone: full width.
export const PHONE_MAX = 768
const GAP = 12 // spotlight to card
const DESKTOP_RIGHT = 48

export function cardColumn(view) {
  if (view.width > PHONE_MAX) return { left: view.width - CARD_WIDTH - DESKTOP_RIGHT, width: CARD_WIDTH }
  return { left: MARGIN, width: view.width - MARGIN * 2 }
}

// Below the spotlight when the card fits there, else above it. A spotlight
// beside the column (no sideways overlap) gets the card lined up with its
// top. Without one, the middle of the screen.
export function placeCard(rect, height, view) {
  const { left, width } = cardColumn(view)
  const clampY = y => Math.max(MARGIN, Math.min(y, view.height - height - MARGIN))
  if (!rect) return { left, width, top: clampY(Math.round((view.height - height) / 2)) }
  const beside = rect.right + PAD <= left || rect.left - PAD >= left + width
  if (beside) return { left, width, top: clampY(rect.top) }
  const below = rect.bottom + PAD + GAP
  if (below + height <= view.height - MARGIN) return { left, width, top: below }
  const above = rect.top - PAD - GAP - height
  if (above >= MARGIN) return { left, width, top: above }
  // Fits neither way: the roomier side.
  return { left, width, top: clampY(rect.top > view.height - rect.bottom ? MARGIN : view.height - height - MARGIN) }
}

export function overlaps(a, b) {
  return a.left < b.left + b.width && b.left < a.left + a.width &&
    a.top < b.top + b.height && b.top < a.top + a.height
}
