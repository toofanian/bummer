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

// The card sits in one place at one size for the whole tour, so its buttons
// never move; only the spotlight does (#391). Desktop: bottom right, above
// the player bar, clear of the side rail, the filter column and the headers
// the steps light up. Phone: full width, just above the mini player and tab
// bar, below the top bars and first rows; a target under it is scrolled up
// first (Tour.jsx).
export const PHONE_MAX = 768
const DESKTOP_RIGHT = 48
const DESKTOP_BOTTOM = 120 // above the player bar
const PHONE_BOTTOM = 124 // above the mini player and the tab bar

export function fixedCardPlace(view, height) {
  if (view.width > PHONE_MAX) {
    return { left: view.width - CARD_WIDTH - DESKTOP_RIGHT, top: view.height - height - DESKTOP_BOTTOM, width: CARD_WIDTH, height }
  }
  const width = view.width - MARGIN * 2
  return { left: MARGIN, top: Math.max(MARGIN, view.height - height - PHONE_BOTTOM), width, height }
}

export function overlaps(a, b) {
  return a.left < b.left + b.width && b.left < a.left + a.width &&
    a.top < b.top + b.height && b.top < a.top + a.height
}
