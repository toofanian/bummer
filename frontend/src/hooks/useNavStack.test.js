import { describe, it, expect, vi, afterEach } from 'vitest'
import { captureScroll, restoreScroll } from './useNavStack'

function pane(name, { scrollTop = 0, maxScroll = 10_000 } = {}) {
  const el = document.createElement('div')
  el.dataset.navScroll = name
  let top = scrollTop
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: v => { top = Math.max(0, Math.min(v, el.maxScroll)) },
  })
  el.maxScroll = maxScroll
  document.body.appendChild(el)
  return el
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('captureScroll', () => {
  it('records scrolled panes by name and skips the ones at the top', () => {
    pane('album', { scrollTop: 420 })
    pane('album-tracks', { scrollTop: 0 })
    pane('group-albums', { scrollTop: 33 })
    expect(captureScroll()).toEqual({ album: 420, 'group-albums': 33 })
  })
})

describe('restoreScroll', () => {
  it('puts each pane back at once when it is tall enough', () => {
    const a = pane('album')
    const b = pane('group')
    restoreScroll({ album: 300, group: 50 })
    expect(a.scrollTop).toBe(300)
    expect(b.scrollTop).toBe(50)
  })

  it('keeps trying while the content is still arriving', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'Date'] })
    const a = pane('album', { maxScroll: 100 })
    restoreScroll({ album: 600 })
    expect(a.scrollTop).toBe(100)
    a.maxScroll = 1000 // the tracks came in
    vi.advanceTimersToNextFrame()
    expect(a.scrollTop).toBe(600)
  })

  it('keeps the place while the page shifts under it (tracks loading above)', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'Date'] })
    const a = pane('album')
    restoreScroll({ album: 600 })
    a.scrollTop = 568 // scroll anchoring moved it
    vi.advanceTimersToNextFrame()
    expect(a.scrollTop).toBe(600)
  })

  it('leaves the panes alone once the person touches or scrolls', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'Date'] })
    const a = pane('album', { maxScroll: 100 })
    restoreScroll({ album: 600 })
    window.dispatchEvent(new Event('touchstart'))
    a.scrollTop = 20 // they scrolled up
    a.maxScroll = 1000
    vi.advanceTimersToNextFrame()
    expect(a.scrollTop).toBe(20)
  })

  it('gives up after the timeout', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'Date'] })
    const a = pane('album', { maxScroll: 100 })
    restoreScroll({ album: 600 }, { timeout: 100 })
    vi.advanceTimersByTime(200)
    a.maxScroll = 1000
    vi.advanceTimersToNextFrame()
    expect(a.scrollTop).toBe(100)
  })
})

describe('useNavStack capture (#342)', () => {
  it('keeps a picture of each screen it leaves, for the back swipe', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useNavStack } = await import('./useNavStack')
    let n = 0
    const capture = vi.fn(() => ({ pic: ++n }))
    const { result } = renderHook(() => useNavStack({ snapshot: () => ({ view: 'home' }), restore: () => {}, capture }))
    act(() => result.current.push())
    act(() => result.current.push())
    expect(result.current.top.ghost).toEqual({ pic: 2 })
    act(() => { result.current.back() })
    expect(result.current.top.ghost).toEqual({ pic: 1 })
  })

  it('works without capture', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useNavStack } = await import('./useNavStack')
    const { result } = renderHook(() => useNavStack({ snapshot: () => ({ view: 'home' }), restore: () => {} }))
    act(() => result.current.push())
    expect(result.current.top.ghost).toBeNull()
  })
})

describe('useNavStack root() (#343)', () => {
  it('goes back to the first screen of the trail and empties it', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useNavStack } = await import('./useNavStack')
    let screenNow = 'list'
    const restore = vi.fn(s => { screenNow = s.screen })
    const { result } = renderHook(() => useNavStack({ snapshot: () => ({ screen: screenNow }), restore }))
    act(() => { result.current.push(); screenNow = 'artist' })
    act(() => { result.current.push(); screenNow = 'album' })
    expect(result.current.depth).toBe(2)

    let ok
    act(() => { ok = result.current.root() })
    expect(ok).toBe(true)
    expect(restore).toHaveBeenCalledTimes(1)
    expect(restore.mock.calls[0][0].screen).toBe('list')
    expect(result.current.depth).toBe(0)
    expect(result.current.bottom).toBe(null)
  })

  it('does nothing on an empty trail', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useNavStack } = await import('./useNavStack')
    const restore = vi.fn()
    const { result } = renderHook(() => useNavStack({ snapshot: () => ({}), restore }))
    let ok
    act(() => { ok = result.current.root() })
    expect(ok).toBe(false)
    expect(restore).not.toHaveBeenCalled()
  })

  it('exposes the first screen of the trail as bottom', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useNavStack } = await import('./useNavStack')
    let n = 0
    const { result } = renderHook(() => useNavStack({ snapshot: () => ({ n: n++ }), restore: () => {} }))
    act(() => result.current.push())
    act(() => result.current.push())
    expect(result.current.bottom.n).toBe(0)
  })
})
