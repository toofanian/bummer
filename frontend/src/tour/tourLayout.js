// Where the walkthrough's spotlight and card go on screen (#355).

export const PAD = 6 // spotlight around the target
const GAP = 12 // spotlight to card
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

// Where the card goes: below the spotlight, else above, else beside it, else
// over the bottom of the screen. Without a target, in the middle.
export function placeCard(rect, card, view) {
  const width = Math.min(card.width, view.width - MARGIN * 2)
  const clampX = x => Math.max(MARGIN, Math.min(x, view.width - width - MARGIN))
  const clampY = y => Math.max(MARGIN, Math.min(y, view.height - card.height - MARGIN))
  if (!rect) {
    return { left: (view.width - width) / 2, top: Math.max(MARGIN, (view.height - card.height) / 2), width }
  }
  const centerX = clampX(rect.left + rect.width / 2 - width / 2)
  const below = rect.bottom + PAD + GAP
  if (below + card.height <= view.height - MARGIN) return { left: centerX, top: below, width }
  const above = rect.top - PAD - GAP - card.height
  if (above >= MARGIN) return { left: centerX, top: above, width }
  const right = rect.right + PAD + GAP
  if (right + width <= view.width - MARGIN) return { left: right, top: clampY(rect.top), width }
  const left = rect.left - PAD - GAP - width
  if (left >= MARGIN) return { left, top: clampY(rect.top), width }
  return { left: centerX, top: view.height - card.height - MARGIN * 2, width }
}
