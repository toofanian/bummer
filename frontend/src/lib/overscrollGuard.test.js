import { guardStandaloneOverscroll, installOverscrollGuard, isStandalone } from './overscrollGuard'

function scroller({ overflowY = 'auto', overflowX = 'visible', scrollHeight = 1000, clientHeight = 500, scrollTop = 0, scrollWidth = 300, clientWidth = 300, scrollLeft = 0 } = {}) {
  const el = document.createElement('div')
  el.style.overflowY = overflowY
  el.style.overflowX = overflowX
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight })
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth })
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth })
  el.scrollTop = scrollTop
  el.scrollLeft = scrollLeft
  Object.defineProperty(el, 'scrollTop', { configurable: true, writable: true, value: scrollTop })
  Object.defineProperty(el, 'scrollLeft', { configurable: true, writable: true, value: scrollLeft })
  return el
}

function touch(target, type, x, y) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] })
  target.dispatchEvent(event)
  return event
}

// Drag from (x0, y0) to (x1, y1); returns whether the move was blocked.
function drag(target, [x0, y0], [x1, y1]) {
  touch(target, 'touchstart', x0, y0)
  const move = touch(target, 'touchmove', x1, y1)
  touch(target, 'touchend')
  return move.defaultPrevented
}

describe('installOverscrollGuard', () => {
  let uninstall
  beforeEach(() => { uninstall = installOverscrollGuard(document) })
  afterEach(() => { uninstall(); document.body.innerHTML = '' })

  it('blocks a pull on chrome that has no scroller (header, tab bar)', () => {
    const header = document.createElement('header')
    document.body.appendChild(header)
    expect(drag(header, [100, 100], [100, 160])).toBe(true)
    expect(drag(header, [100, 160], [100, 100])).toBe(true)
  })

  it('blocks a pull down when the scroller is already at the top', () => {
    const list = scroller({ scrollTop: 0 })
    const item = document.createElement('div')
    list.appendChild(item)
    document.body.appendChild(list)
    expect(drag(item, [100, 100], [100, 160])).toBe(true)
  })

  it('allows scrolling back up when the scroller is not at the top', () => {
    const list = scroller({ scrollTop: 200 })
    document.body.appendChild(list)
    expect(drag(list, [100, 100], [100, 160])).toBe(false)
  })

  it('allows scrolling down from the top', () => {
    const list = scroller({ scrollTop: 0 })
    document.body.appendChild(list)
    expect(drag(list, [100, 160], [100, 100])).toBe(false)
  })

  it('blocks a push up when the scroller is at the bottom', () => {
    const list = scroller({ scrollTop: 500 })
    document.body.appendChild(list)
    expect(drag(list, [100, 160], [100, 100])).toBe(true)
  })

  it('blocks a pull inside an overflow-auto element whose content fits', () => {
    const list = scroller({ scrollHeight: 400, clientHeight: 500 })
    document.body.appendChild(list)
    expect(drag(list, [100, 100], [100, 160])).toBe(true)
  })

  it('ignores overflow-hidden ancestors', () => {
    const box = scroller({ overflowY: 'hidden', scrollTop: 200 })
    document.body.appendChild(box)
    expect(drag(box, [100, 100], [100, 160])).toBe(true)
  })

  it('lets an outer vertical scroller take a vertical drag that starts in a horizontal row', () => {
    const list = scroller({ scrollTop: 200 })
    const row = scroller({ overflowY: 'hidden', overflowX: 'auto', scrollWidth: 900, clientWidth: 300 })
    list.appendChild(row)
    document.body.appendChild(list)
    expect(drag(row, [100, 100], [102, 160])).toBe(false)
  })

  it('allows a horizontal swipe in a horizontal row', () => {
    const list = scroller({ scrollTop: 0 })
    const row = scroller({ overflowY: 'hidden', overflowX: 'auto', scrollWidth: 900, clientWidth: 300 })
    list.appendChild(row)
    document.body.appendChild(list)
    expect(drag(row, [200, 100], [120, 102])).toBe(false)
  })

  it('blocks a horizontal swipe past the start of a horizontal row', () => {
    const row = scroller({ overflowY: 'hidden', overflowX: 'auto', scrollWidth: 900, clientWidth: 300, scrollLeft: 0 })
    document.body.appendChild(row)
    expect(drag(row, [120, 100], [200, 102])).toBe(true)
  })

  it('never blocks range inputs (volume / seek sliders)', () => {
    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.appendChild(slider)
    expect(drag(slider, [100, 100], [100, 160])).toBe(false)
  })

  it('ignores multi-touch gestures', () => {
    const header = document.createElement('header')
    document.body.appendChild(header)
    touch(header, 'touchstart', 100, 100)
    const event = new Event('touchmove', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'touches', { value: [{ clientX: 100, clientY: 160 }, { clientX: 200, clientY: 200 }] })
    header.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('follows a direction change within one gesture', () => {
    const list = scroller({ scrollTop: 0 })
    document.body.appendChild(list)
    touch(list, 'touchstart', 100, 100)
    expect(touch(list, 'touchmove', 100, 130).defaultPrevented).toBe(true)
    expect(touch(list, 'touchmove', 100, 90).defaultPrevented).toBe(false)
  })

  it('stops blocking once uninstalled', () => {
    uninstall()
    const header = document.createElement('header')
    document.body.appendChild(header)
    expect(drag(header, [100, 100], [100, 160])).toBe(false)
    uninstall = () => {}
  })
})

describe('isStandalone', () => {
  it('is true for display-mode standalone', () => {
    const win = { matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }), navigator: {} }
    expect(isStandalone(win)).toBe(true)
  })

  it('is true for iOS navigator.standalone', () => {
    const win = { matchMedia: () => ({ matches: false }), navigator: { standalone: true } }
    expect(isStandalone(win)).toBe(true)
  })

  it('is false in a browser tab', () => {
    const win = { matchMedia: () => ({ matches: false }), navigator: {} }
    expect(isStandalone(win)).toBe(false)
  })
})

describe('guardStandaloneOverscroll', () => {
  afterEach(() => { document.body.innerHTML = '' })

  function pullOnChrome() {
    const header = document.createElement('header')
    document.body.appendChild(header)
    return drag(header, [100, 100], [100, 160])
  }

  it('installs the guard in the home-screen app', () => {
    const win = { matchMedia: () => ({ matches: false }), navigator: { standalone: true } }
    const uninstall = guardStandaloneOverscroll(win, document)
    expect(pullOnChrome()).toBe(true)
    uninstall()
  })

  it('leaves a browser tab alone', () => {
    const win = { matchMedia: () => ({ matches: false }), navigator: {} }
    const uninstall = guardStandaloneOverscroll(win, document)
    expect(pullOnChrome()).toBe(false)
    uninstall()
  })
})
