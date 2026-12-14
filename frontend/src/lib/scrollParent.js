// Helpers for virtualized lists that live inside a scrolling container they
// don't own (App.jsx wraps each view in an `overflow-y-auto` div).

const SCROLLS = /(auto|scroll|overlay)/

export function rootScroller() {
  return document.scrollingElement || document.documentElement
}

export function isRootScroller(el) {
  return el === document.scrollingElement || el === document.documentElement || el === document.body
}

// Nearest ancestor of `node` that scrolls vertically, or the document.
export function findScrollParent(node) {
  let el = node?.parentElement
  while (el && el !== document.body && el !== document.documentElement) {
    const { overflowY } = getComputedStyle(el)
    if (SCROLLS.test(overflowY)) return el
    el = el.parentElement
  }
  return rootScroller()
}

// Distance from the top of the scroller's content to the top of `el`.
export function offsetWithin(el, scroller) {
  const top = el.getBoundingClientRect().top
  if (isRootScroller(scroller)) return top + (window.scrollY || 0)
  return top - scroller.getBoundingClientRect().top + scroller.scrollTop
}
