// Tapping the tab you are already on scrolls its screen back to the top
// (#343), like iOS. A screen can scroll in more than one place (Home's
// sub-tabs, the Library list, a page under its bar), so every pane in it that
// is scrolled down goes back up. Hidden sub-tabs (inert or aria-hidden) keep
// their place.

const HIDDEN = '[inert], [aria-hidden="true"]'

function behavior() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth'
  } catch {
    return 'smooth'
  }
}

// Returns how many panes it scrolled.
export function scrollToTop(root) {
  if (!root) return 0
  const how = behavior()
  let n = 0
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.scrollTop <= 0) continue
    const hidden = el.closest(HIDDEN)
    if (hidden && hidden !== root && root.contains(hidden)) continue
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: 0, behavior: how })
    else el.scrollTop = 0
    n++
  }
  return n
}

// A sub-tab tapped again while open (Home's Added/Played, the Library's
// Albums/Artists/Labels, Digest's sections): its pane is the nearest
// [data-tab=id] around the tab bar that is in view.
export function scrollTabToTop(fromEl, id) {
  for (let el = fromEl?.parentElement; el; el = el.parentElement) {
    const panes = [...el.querySelectorAll(`[data-tab="${id}"]`)].filter(p => !p.closest(HIDDEN))
    if (panes.length) return scrollToTop(panes[0])
  }
  return 0
}
