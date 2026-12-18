import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useEffect } from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import useEdgeSwipeBack, { EDGE } from './useEdgeSwipeBack'

const WIDTH = 400

const api = {}
function Screen({ onBack, enabled = true, underlay }) {
  const { ref, animateIn, animateBack } = useEdgeSwipeBack({ onBack, enabled, underlay })
  useEffect(() => { Object.assign(api, { animateIn, animateBack }) })
  return (
    <div ref={ref} data-testid="screen">
      <div data-testid="body">album page</div>
    </div>
  )
}

const touch = (x, y = 300) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })

describe('useEdgeSwipeBack', () => {
  let now
  beforeEach(() => {
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: WIDTH, bottom: 800, width: WIDTH, height: 800, x: 0, y: 0,
    })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  function swipe(target, from, to, ms, y = 300) {
    fireEvent.touchStart(target, touch(from, y))
    now += ms / 2
    fireEvent.touchMove(target, touch((from + to) / 2, y))
    now += ms / 2
    fireEvent.touchMove(target, touch(to, y))
    fireEvent.touchEnd(target, touch(to, y))
  }

  it('moves the screen with the finger from the left edge', () => {
    render(<Screen onBack={vi.fn()} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    now += 16
    const notPrevented = fireEvent.touchMove(body, touch(25))
    now += 16
    fireEvent.touchMove(body, touch(125))
    expect(notPrevented).toBe(false) // the page doesn't scroll under the drag
    expect(screen.getByTestId('screen').style.transform).toBe('translate3d(120px, 0, 0)')
  })

  it('goes back after a drag past 40% of the width, once the slide finishes', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    swipe(screen.getByTestId('body'), 5, 5 + WIDTH * 0.5, 1000)
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByTestId('screen').style.transform).toBe(`translate3d(${WIDTH}px, 0, 0)`)
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('goes back after a short quick flick', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    swipe(screen.getByTestId('body'), 5, 85, 60)
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('counts a short drag whose moves all land at once as a flick', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    swipe(screen.getByTestId('body'), 5, 105, 0)
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('judges the flick by the last moment of the drag, not one jittery move', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    // Slow drag, then the finger stops...
    for (let x = 15; x <= 105; x += 10) { now += 100; fireEvent.touchMove(body, touch(x)) }
    now += 200
    fireEvent.touchMove(body, touch(106))
    // ...and one last move a millisecond later jumps a few pixels.
    now += 1
    fireEvent.touchMove(body, touch(110))
    fireEvent.touchEnd(body, touch(110))
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('springs back after a short slow drag', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    swipe(screen.getByTestId('body'), 5, 85, 900)
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('springs back when the drag ends moving left', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    now += 300
    fireEvent.touchMove(body, touch(260))
    now += 20
    fireEvent.touchMove(body, touch(230))
    fireEvent.touchEnd(body, touch(230))
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('ignores drags that start away from the edge', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(EDGE + 20))
    const notPrevented = fireEvent.touchMove(body, touch(EDGE + 200))
    fireEvent.touchEnd(body, touch(EDGE + 200))
    vi.runAllTimers()
    expect(notPrevented).toBe(true)
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('leaves a vertical scroll from the edge alone', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5, 300))
    const first = fireEvent.touchMove(body, touch(7, 280))
    const later = fireEvent.touchMove(body, touch(200, 100))
    fireEvent.touchEnd(body, touch(200, 100))
    vi.runAllTimers()
    expect(first).toBe(true)
    expect(later).toBe(true)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('does nothing when there is nowhere to go back to', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} enabled={false} />)
    swipe(screen.getByTestId('body'), 5, 300, 200)
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('shows the previous screen underneath while dragging, and takes it away after', () => {
    const ghost = document.createElement('div')
    ghost.textContent = 'previous screen'
    const underlay = vi.fn(() => ghost)
    render(<Screen onBack={vi.fn()} underlay={underlay} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    expect(underlay).not.toHaveBeenCalled() // only once the drag is a drag
    now += 16
    fireEvent.touchMove(body, touch(30))
    expect(underlay).toHaveBeenCalledTimes(1)
    expect(document.body.contains(ghost)).toBe(true)
    // Shifted left a little and dimmed, as on iOS.
    expect(ghost.style.transform).toMatch(/translate3d\(-\d+(\.\d+)?px, 0, 0\)/)
    now += 900
    fireEvent.touchMove(body, touch(40))
    fireEvent.touchEnd(body, touch(40))
    vi.runAllTimers()
    expect(document.body.contains(ghost)).toBe(false)
  })

  it('keeps the previous screen over the restored one for a moment after going back', () => {
    const ghost = document.createElement('div')
    const onBack = vi.fn(() => { expect(document.body.contains(ghost)).toBe(true) })
    render(<Screen onBack={onBack} underlay={() => ghost} />)
    swipe(screen.getByTestId('body'), 5, 300, 300)
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(document.body.contains(ghost)).toBe(false)
  })

  it('stands down when the browser goes back on its own mid-drag (Safari edge swipe)', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    now += 16
    fireEvent.touchMove(body, touch(200))
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    expect(screen.getByTestId('screen').style.transform).toBe('')
    now += 16
    fireEvent.touchMove(body, touch(300))
    fireEvent.touchEnd(body, touch(300))
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('springs back when the system cancels the touch', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(5))
    now += 16
    fireEvent.touchMove(body, touch(300))
    fireEvent.touchCancel(body, touch(300))
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('leaves touches on elements with their own swipe alone', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const own = document.createElement('div')
    own.setAttribute('data-own-swipe', '')
    screen.getByTestId('body').appendChild(own)
    fireEvent.touchStart(own, touch(5))
    const notPrevented = fireEvent.touchMove(own, touch(300))
    fireEvent.touchEnd(own, touch(300))
    vi.runAllTimers()
    expect(notPrevented).toBe(true)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('slides a newly opened page in from the right over the previous screen', () => {
    const ghost = document.createElement('div')
    render(<Screen onBack={vi.fn()} underlay={() => ghost} />)
    const el = screen.getByTestId('screen')
    act(() => api.animateIn())
    // Starts off to the right, then glides to its place.
    expect(el.style.transform).toBe('translate3d(0px, 0, 0)')
    expect(el.style.transition).toMatch(/transform \d+ms/)
    expect(document.body.contains(ghost)).toBe(true)
    expect(ghost.style.transform).toMatch(/translate3d\(-\d+(\.\d+)?px, 0, 0\)/)
    vi.runAllTimers()
    expect(el.style.transform).toBe('')
    expect(document.body.contains(ghost)).toBe(false)
  })

  it('Back slides the page out to the right, then goes back', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    let started
    act(() => { started = api.animateBack() })
    expect(started).toBe(true)
    expect(screen.getByTestId('screen').style.transform).toBe(`translate3d(${WIDTH}px, 0, 0)`)
    expect(onBack).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('a swipe from the edge can catch a page still sliding in', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    act(() => api.animateIn())
    swipe(screen.getByTestId('body'), 5, 300, 300)
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('Back during the slide-in still goes back, once', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    act(() => api.animateIn())
    act(() => { api.animateBack() })
    vi.runAllTimers()
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('screen').style.transform).toBe('')
  })

  it('does not animate Back when there is nowhere to go back to', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} enabled={false} />)
    expect(api.animateBack()).toBe(false)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('skips the animations when the phone asks for reduced motion', () => {
    const mm = window.matchMedia
    window.matchMedia = q => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })
    try {
      const onBack = vi.fn()
      render(<Screen onBack={onBack} />)
      act(() => api.animateIn())
      expect(screen.getByTestId('screen').style.transform).toBe('')
      expect(api.animateBack()).toBe(false)
    } finally {
      window.matchMedia = mm
    }
  })

  it('ignores a second finger', () => {
    const onBack = vi.fn()
    render(<Screen onBack={onBack} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, { touches: [{ clientX: 5, clientY: 300 }, { clientX: 200, clientY: 300 }] })
    fireEvent.touchMove(body, touch(300))
    fireEvent.touchEnd(body, touch(300))
    vi.runAllTimers()
    expect(onBack).not.toHaveBeenCalled()
  })
})
