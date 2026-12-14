// jsdom has no layout: every size is 0. Virtualized lists need a viewport and
// row heights to pick which rows to render. stubLayout() gives elements marked
// data-scroller a viewport, and measured rows (data-index) a fixed height.
// Returns a function that removes the stubs.
export function stubLayout({ viewport = 300, row = 50, width = 1024 } = {}) {
  const proto = HTMLElement.prototype
  const defs = {
    // The document is a scroller too (window.innerHeight is its viewport).
    clientHeight: { get() { return this.dataset?.scroller != null || this === document.documentElement ? viewport : 0 } },
    clientWidth: { get() { return this.dataset?.scroller != null ? width : 0 } },
    offsetHeight: { get() { return this.hasAttribute?.('data-index') ? row : 0 } },
    // Tall enough to scroll anywhere in the tests' lists.
    scrollHeight: { get() { return this.dataset?.scroller != null ? 10_000_000 : 0 } },
    // jsdom has no element scrollTo: move and report a scroll, like a browser.
    scrollTo: {
      writable: true,
      value: function scrollTo(opts, y) {
        this.scrollTop = typeof opts === 'object' ? opts.top ?? this.scrollTop : y
        this.dispatchEvent(new Event('scroll'))
      },
    },
  }
  // Content inside a scroller moves up as it scrolls (lists start at its top).
  defs.getBoundingClientRect = {
    writable: true,
    value: function getBoundingClientRect() {
      const scroller = this.closest?.('[data-scroller]')
      const top = scroller && scroller !== this ? -scroller.scrollTop : 0
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top }
    },
  }
  for (const [name, def] of Object.entries(defs)) {
    Object.defineProperty(proto, name, { configurable: true, ...def })
  }
  return () => {
    for (const name of Object.keys(defs)) delete proto[name]
  }
}
