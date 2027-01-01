import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useRef } from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import useTrackSwipe from './useTrackSwipe'

function Probe({ onNext, onPrevious, onUpDrag, onUpEnd, onSideDrag, onSideEnd, onClick, enabled, spin }) {
  const ref = useRef(null)
  const contentRef = useRef(null)
  useTrackSwipe(ref, { contentRef, onNext, onPrevious, onUpDrag, onUpEnd, onSideDrag, onSideEnd, enabled, spin })
  return (
    <div ref={ref} data-testid="area" onClick={onClick}>
      <div ref={contentRef} data-testid="content">Song</div>
    </div>
  )
}

const t = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })

describe('useTrackSwipe', () => {
  let now
  beforeEach(() => {
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function drag(el, points) {
    const [[x0, y0, t0], ...rest] = points
    now = t0
    fireEvent.touchStart(el, t(x0, y0))
    let last = [x0, y0]
    for (const [x, y, tt] of rest) {
      now = tt
      fireEvent.touchMove(el, t(x, y))
      last = [x, y]
    }
    fireEvent.touchEnd(el, t(...last))
  }

  it('reports a sideways drag as it moves, so the text can follow the finger (#492)', () => {
    const onSideDrag = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onSideDrag={onSideDrag} />)
    const area = screen.getByTestId('area')
    now = 0; fireEvent.touchStart(area, t(200, 50))
    now = 50; fireEvent.touchMove(area, t(160, 50))
    expect(onSideDrag).toHaveBeenLastCalledWith(-40)
  })

  it('on release it says which way the text should go: -1 next, +1 previous, 0 back (#492)', () => {
    const onSideEnd = vi.fn(); const onNext = vi.fn()
    const order = []
    onSideEnd.mockImplementation(d => order.push(`end ${d}`))
    onNext.mockImplementation(() => order.push('next'))
    render(<Probe onNext={onNext} onPrevious={vi.fn()} onSideEnd={onSideEnd} />)
    const area = screen.getByTestId('area')
    drag(area, [[300, 50, 0], [200, 50, 50]])
    expect(order).toEqual(['end -1', 'next'])
    act(() => { vi.advanceTimersByTime(1000) })
    drag(area, [[100, 50, 2000], [200, 50, 2050]])
    expect(onSideEnd).toHaveBeenLastCalledWith(1)
    act(() => { vi.advanceTimersByTime(1000) })
    drag(area, [[200, 50, 4000], [180, 50, 4300], [170, 50, 4600], [170, 50, 4900]])
    expect(onSideEnd).toHaveBeenLastCalledWith(0)
  })

  it('an up swipe does not move the text (#492)', () => {
    const onSideDrag = vi.fn(); const onSideEnd = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onUpDrag={vi.fn()} onUpEnd={vi.fn()} onSideDrag={onSideDrag} onSideEnd={onSideEnd} />)
    drag(screen.getByTestId('area'), [[200, 300, 0], [200, 100, 50]])
    expect(onSideDrag).not.toHaveBeenCalled()
    expect(onSideEnd).not.toHaveBeenCalled()
  })

  it('with spin off, swipes still skip but nothing turns (#492: mini player)', () => {
    const onNext = vi.fn()
    render(<Probe onNext={onNext} onPrevious={vi.fn()} spin={false} />)
    const area = screen.getByTestId('area')
    const content = screen.getByTestId('content')
    now = 0; fireEvent.touchStart(area, t(300, 50))
    now = 30; fireEvent.touchMove(area, t(260, 50))
    expect(content.style.transform).toBe('')
    now = 50; fireEvent.touchMove(area, t(200, 50))
    fireEvent.touchEnd(area, t(200, 50))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(content.style.transform).toBe('')
    act(() => { vi.advanceTimersByTime(1000) })
    expect(content.style.transform).toBe('')
  })

  it('marks the area as owning its swipes', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    expect(screen.getByTestId('area')).toHaveAttribute('data-own-swipe')
  })

  it('content tilts a little with the finger', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    const el = screen.getByTestId('area')
    now = 0; fireEvent.touchStart(el, t(200, 50))
    now = 100; fireEvent.touchMove(el, t(170, 52))
    expect(screen.getByTestId('content').style.transform).toBe('rotate(3.46deg) scale(0.945)')
  })

  it('the further you drag, the harder it turns, but it never hits a stop (#413)', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    const el = screen.getByTestId('area')
    const deg = () => Number(/rotate\((-?[\d.]+)deg\)/.exec(screen.getByTestId('content').style.transform)[1])
    now = 0; fireEvent.touchStart(el, t(1000, 50))
    const angles = [100, 200, 300, 400, 600].map((d, i) => {
      now = 100 * (i + 1); fireEvent.touchMove(el, t(1000 - d, 52))
      return deg()
    })
    // Always still turning...
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThan(angles[i - 1])
    // ...but each 100 px adds less than the one before...
    expect(angles[1] - angles[0]).toBeLessThan(angles[0])
    expect(angles[2] - angles[1]).toBeLessThan(angles[1] - angles[0])
    // ...and it stays a tilt, not a turn.
    expect(angles.at(-1)).toBeLessThan(15)
    now = 900; fireEvent.touchMove(el, t(1600, 52))
    expect(deg()).toBeCloseTo(-angles.at(-1), 1)
  })

  it('a long slow drag left skips to the next track', () => {
    const onNext = vi.fn(); const onPrevious = vi.fn()
    render(<Probe onNext={onNext} onPrevious={onPrevious} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [250, 50, 500], [180, 50, 1000], [180, 50, 1200]])
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('a quick flick right goes to the previous track', () => {
    const onNext = vi.fn(); const onPrevious = vi.fn()
    render(<Probe onNext={onNext} onPrevious={onPrevious} />)
    drag(screen.getByTestId('area'), [[100, 50, 0], [130, 50, 20], [160, 50, 40]])
    expect(onPrevious).toHaveBeenCalledTimes(1)
    expect(onNext).not.toHaveBeenCalled()
  })

  it('a short slow drag springs back without skipping', () => {
    const onNext = vi.fn(); const onPrevious = vi.fn()
    render(<Probe onNext={onNext} onPrevious={onPrevious} />)
    drag(screen.getByTestId('area'), [[200, 50, 0], [180, 50, 300], [170, 50, 600], [170, 50, 900]])
    expect(onNext).not.toHaveBeenCalled()
    expect(onPrevious).not.toHaveBeenCalled()
    expect(screen.getByTestId('content').style.transform).toBe('rotate(0deg) scale(1)')
  })

  // jsdom has no Web Animations: record what the spin asks for.
  function mockAnimate() {
    const calls = []
    HTMLElement.prototype.animate = function (keyframes, options) {
      calls.push({ keyframes, options })
      return { cancel() {}, set onfinish(fn) { fn?.() } }
    }
    return calls
  }

  it('a skip spins the content a full turn: forward (clockwise) for next', () => {
    const calls = mockAnimate()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [200, 50, 50]])
    const frames = calls.at(-1).keyframes.map(k => k.transform)
    expect(frames.at(-1)).toBe('rotate(360deg) scale(1)')
    delete HTMLElement.prototype.animate
  })

  it('the skip spin takes 800 ms, slower than before (#413)', () => {
    const calls = mockAnimate()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [200, 50, 50]])
    expect(calls.at(-1).options.duration).toBe(800)
    delete HTMLElement.prototype.animate
  })

  it('a second skip during a spin carries on from where the cover is, one more turn on (#413)', () => {
    const calls = []
    let progress = 0.5
    HTMLElement.prototype.animate = function (keyframes, options) {
      calls.push({ keyframes, options })
      return { cancel() {}, effect: { getComputedTiming: () => ({ progress }) }, onfinish: null }
    }
    const onNext = vi.fn()
    render(<Probe onNext={onNext} onPrevious={vi.fn()} />)
    const area = screen.getByTestId('area')
    drag(area, [[300, 50, 0], [200, 50, 50]])
    act(() => { vi.advanceTimersByTime(400) })
    // Halfway through the first turn (from the drag's 7.5 deg tilt to 360):
    // the second starts there.
    drag(area, [[300, 50, 1000], [200, 50, 1050]])
    const second = calls.at(-1).keyframes.map(k => k.transform)
    expect(second[0]).toMatch(/^rotate\(183.75deg\)/)
    expect(second.at(-1)).toBe('rotate(720deg) scale(1)')
    // A third, a quarter of the way through the second (183.75 -> 720).
    progress = 0.25
    drag(area, [[300, 50, 2000], [200, 50, 2050]])
    const third = calls.at(-1).keyframes.map(k => k.transform)
    expect(third[0]).toMatch(/^rotate\(317.81deg\)/)
    expect(third.at(-1)).toBe('rotate(1080deg) scale(1)')
    expect(onNext).toHaveBeenCalledTimes(3)
    delete HTMLElement.prototype.animate
  })

  it('the first spin does not snap the cover upright in the middle of the next one (#413)', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    const area = screen.getByTestId('area')
    const content = screen.getByTestId('content')
    drag(area, [[300, 50, 0], [200, 50, 50]])
    act(() => { vi.advanceTimersByTime(500) })
    drag(area, [[300, 50, 1000], [200, 50, 1050]])
    act(() => { vi.advanceTimersByTime(500) }) // past the first spin's end
    expect(content.style.transform).toBe('rotate(720deg) scale(1)')
    act(() => { vi.advanceTimersByTime(400) }) // past the second's
    expect(content.style.transform).toBe('rotate(0deg) scale(1)')
  })

  it('a drag during a spin does not stop or tilt the spinning cover (#413)', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    const area = screen.getByTestId('area')
    const content = screen.getByTestId('content')
    drag(area, [[300, 50, 0], [200, 50, 50]])
    const during = content.style.transform
    now = 1000; fireEvent.touchStart(area, t(300, 50))
    now = 1300; fireEvent.touchMove(area, t(270, 50)) // slow and short: no skip
    expect(content.style.transform).toBe(during)
    now = 1400; fireEvent.touchEnd(area, t(270, 50))
    expect(content.style.transform).toBe(during)
  })

  it('Previous during a Next spin turns back from where it is', () => {
    const calls = []
    HTMLElement.prototype.animate = function (keyframes, options) {
      calls.push({ keyframes, options })
      return { cancel() {}, effect: { getComputedTiming: () => ({ progress: 0.5 }) }, onfinish: null }
    }
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    const area = screen.getByTestId('area')
    drag(area, [[300, 50, 0], [200, 50, 50]])
    drag(area, [[100, 50, 1000], [200, 50, 1050]])
    const back = calls.at(-1).keyframes.map(k => k.transform)
    expect(back[0]).toMatch(/^rotate\(183.75deg\)/)
    expect(back.at(-1)).toBe('rotate(0deg) scale(1)')
    delete HTMLElement.prototype.animate
  })

  it('and backward (anticlockwise) for previous', () => {
    const calls = mockAnimate()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[100, 50, 0], [200, 50, 50]])
    expect(calls.at(-1).keyframes.at(-1).transform).toBe('rotate(-360deg) scale(1)')
    delete HTMLElement.prototype.animate
  })

  it('while it spins it shrinks to fit inside the original square and stays shrunk until the turn is done', () => {
    const calls = mockAnimate()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [200, 50, 50]])
    const frames = calls.at(-1).keyframes.map(k => /rotate\((-?[\d.]+)deg\) scale\(([\d.]+)\)/.exec(k.transform).slice(1).map(Number))
    // It shrinks as it leaves upright, stays at its smallest (45 deg) size for
    // the rest of the turn, and only grows back over the last 45 deg.
    for (const [deg, scale] of frames) {
      const r = (deg * Math.PI) / 180
      const fit = 1 / (Math.abs(Math.cos(r)) + Math.abs(Math.sin(r)))
      const nearUpright = Math.abs(deg) <= 45 || Math.abs(deg - 360) <= 45
      expect(scale).toBeCloseTo(nearUpright ? fit : Math.SQRT1_2, 2)
    }
    expect(frames.filter(f => f[0] > 90 && f[0] < 270).every(f => f[1] < 0.71)).toBe(true)
    expect(frames.at(-1)[1]).toBe(1)
    delete HTMLElement.prototype.animate
  })

  it('after a skip the content comes to rest upright', () => {
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [200, 50, 50]])
    act(() => { vi.runAllTimers() })
    expect(screen.getByTestId('content').style.transform).toBe('rotate(0deg) scale(1)')
  })

  it('a mostly vertical drag is not a skip', () => {
    const onNext = vi.fn()
    render(<Probe onNext={onNext} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[200, 300, 0], [190, 200, 50], [100, 100, 100]])
    expect(onNext).not.toHaveBeenCalled()
  })

  it('swiping up reports where the sheet top should be, and opens past the distance', () => {
    const onUpDrag = vi.fn(); const onUpEnd = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onUpDrag={onUpDrag} onUpEnd={onUpEnd} />)
    const el = screen.getByTestId('area')
    el.getBoundingClientRect = () => ({ top: 700, left: 0, right: 400, bottom: 756, width: 400, height: 56 })
    drag(el, [[200, 720, 0], [200, 690, 300], [200, 560, 900], [200, 560, 1200]])
    expect(onUpDrag).toHaveBeenCalledWith(670)
    expect(onUpDrag).toHaveBeenLastCalledWith(540)
    expect(onUpEnd).toHaveBeenCalledWith(true)
  })

  it('a quick flick up opens even if short', () => {
    const onUpEnd = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onUpDrag={vi.fn()} onUpEnd={onUpEnd} />)
    drag(screen.getByTestId('area'), [[200, 720, 0], [200, 700, 20], [200, 680, 40]])
    expect(onUpEnd).toHaveBeenCalledWith(true)
  })

  it('a short slow drag up drops back', () => {
    const onUpEnd = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onUpDrag={vi.fn()} onUpEnd={onUpEnd} />)
    drag(screen.getByTestId('area'), [[200, 720, 0], [200, 700, 300], [200, 690, 600], [200, 690, 900]])
    expect(onUpEnd).toHaveBeenCalledWith(false)
  })

  it('without an up handler, dragging up does nothing', () => {
    const onNext = vi.fn()
    render(<Probe onNext={onNext} onPrevious={vi.fn()} />)
    drag(screen.getByTestId('area'), [[200, 720, 0], [200, 600, 50]])
    expect(onNext).not.toHaveBeenCalled()
  })

  it('the click that follows a swipe is swallowed, a plain tap still clicks', () => {
    const onClick = vi.fn()
    render(<Probe onNext={vi.fn()} onPrevious={vi.fn()} onClick={onClick} />)
    const el = screen.getByTestId('area')
    drag(el, [[300, 50, 0], [200, 50, 50]])
    fireEvent.click(el)
    expect(onClick).not.toHaveBeenCalled()
    fireEvent.click(el)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('does nothing when disabled', () => {
    const onNext = vi.fn()
    render(<Probe onNext={onNext} onPrevious={vi.fn()} enabled={false} />)
    drag(screen.getByTestId('area'), [[300, 50, 0], [200, 50, 50]])
    expect(onNext).not.toHaveBeenCalled()
  })
})
