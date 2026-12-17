import { describe, it, expect, vi, afterEach } from 'vitest'
import { scrollToTop, scrollTabToTop } from './scrollToTop'

function scrolled(el, top) {
  Object.defineProperty(el, 'scrollTop', { value: top, writable: true, configurable: true })
  return el
}

function pane(html) {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('scrollToTop (#343)', () => {
  it('scrolls every scrolled-down pane in view back to the top, smoothly', () => {
    const root = pane('<div id="a"><div id="b"></div></div><div id="c"></div>')
    const a = scrolled(root.querySelector('#a'), 300)
    const b = scrolled(root.querySelector('#b'), 40)
    const calls = []
    a.scrollTo = opts => calls.push(['a', opts])
    b.scrollTo = opts => calls.push(['b', opts])
    root.querySelector('#c').scrollTo = () => calls.push(['c'])
    expect(scrollToTop(root)).toBe(2)
    expect(calls).toEqual([['a', { top: 0, behavior: 'smooth' }], ['b', { top: 0, behavior: 'smooth' }]])
  })

  it('includes the root itself', () => {
    const root = scrolled(pane(''), 120)
    root.scrollTo = vi.fn()
    expect(scrollToTop(root)).toBe(1)
    expect(root.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('leaves hidden sub-tabs alone (inert or aria-hidden), so they keep their place', () => {
    const root = pane('<div inert><div id="x"></div></div><div aria-hidden="true" id="y"></div><div id="z"></div>')
    const x = scrolled(root.querySelector('#x'), 50)
    const y = scrolled(root.querySelector('#y'), 50)
    const z = scrolled(root.querySelector('#z'), 50)
    expect(scrollToTop(root)).toBe(1)
    expect(x.scrollTop).toBe(50)
    expect(y.scrollTop).toBe(50)
    expect(z.scrollTop).toBe(0)
  })

  it('jumps without animation when the person prefers reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(q => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    const root = scrolled(pane(''), 10)
    root.scrollTo = vi.fn()
    scrollToTop(root)
    expect(root.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })

  it('sets scrollTop where scrollTo is missing, and is a no-op on nothing', () => {
    const root = scrolled(pane(''), 10)
    root.scrollTo = undefined
    expect(scrollToTop(root)).toBe(1)
    expect(root.scrollTop).toBe(0)
    expect(scrollToTop(null)).toBe(0)
  })
})

describe('scrollTabToTop (#343)', () => {
  it("scrolls the open pane of the tab that was tapped again, found near the tab", () => {
    const root = pane('<div role="tablist"><button id="t">Lost</button></div><div><div data-tab="added" inert id="a"></div><div data-tab="lost" id="l"></div></div>')
    const a = scrolled(root.querySelector('#a'), 80)
    const l = scrolled(root.querySelector('#l'), 80)
    l.scrollTo = undefined
    expect(scrollTabToTop(root.querySelector('#t'), 'lost')).toBe(1)
    expect(l.scrollTop).toBe(0)
    expect(a.scrollTop).toBe(80)
  })

  it('skips a hidden pane of the same name', () => {
    const root = pane('<button id="t"></button><div aria-hidden="true"><div data-tab="x" id="h"></div></div>')
    const h = scrolled(root.querySelector('#h'), 80)
    expect(scrollTabToTop(root.querySelector('#t'), 'x')).toBe(0)
    expect(h.scrollTop).toBe(80)
  })
})
