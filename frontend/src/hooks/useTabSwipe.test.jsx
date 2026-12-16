import { render, fireEvent, act } from '@testing-library/react'
import { useState } from 'react'
import { useTabSwipe } from './useTabSwipe'

const TABS = ['a', 'b', 'c']

function Pager({ initial = 'b', onChange, children }) {
  const [tab, setTab] = useState(initial)
  const ref = useTabSwipe({
    tabs: TABS,
    activeTab: tab,
    onChange: id => { onChange?.(id); setTab(id) },
  })
  return (
    <div>
      <div data-testid="tab">{tab}</div>
      <div ref={ref} data-testid="area">
        {TABS.map(id => (
          <div key={id} data-tab={id} data-testid={`pane-${id}`} className={id === tab ? '' : 'opacity-0'}>
            {id === tab && <p data-testid="content">content</p>}
            {id === tab && children}
          </div>
        ))}
      </div>
    </div>
  )
}

function swipe(el, { from = [500, 300], to, steps = 4, ms = 400 }) {
  const [x0, y0] = from
  const [x1, y1] = to
  fireEvent.touchStart(el, { touches: [{ clientX: x0, clientY: y0 }] })
  for (let i = 1; i <= steps; i++) {
    vi.advanceTimersByTime(ms / steps)
    const x = x0 + ((x1 - x0) * i) / steps
    const y = y0 + ((y1 - y0) * i) / steps
    fireEvent.touchMove(el, { touches: [{ clientX: x, clientY: y }] })
  }
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: x1, clientY: y1 }], touches: [] })
  act(() => { vi.advanceTimersByTime(1000) })
}

describe('useTabSwipe', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.innerWidth = 1000
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('swiping left goes to the next tab', () => {
    const { getByTestId } = render(<Pager />)
    swipe(getByTestId('content'), { to: [100, 300] })
    expect(getByTestId('tab')).toHaveTextContent('c')
  })

  it('swiping right goes to the previous tab', () => {
    const { getByTestId } = render(<Pager />)
    swipe(getByTestId('content'), { to: [900, 300] })
    expect(getByTestId('tab')).toHaveTextContent('a')
  })

  it('a short slow drag springs back', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager onChange={onChange} />)
    swipe(getByTestId('content'), { to: [400, 300], ms: 800 })
    expect(onChange).not.toHaveBeenCalled()
    expect(getByTestId('pane-b').style.transform).toBe('')
    expect(getByTestId('pane-c').style.opacity).toBe('')
  })

  it('a quick flick switches even when short', () => {
    const { getByTestId } = render(<Pager />)
    swipe(getByTestId('content'), { to: [420, 300], ms: 80 })
    expect(getByTestId('tab')).toHaveTextContent('c')
  })

  it('does nothing past the last tab', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager initial="c" onChange={onChange} />)
    swipe(getByTestId('content'), { to: [100, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does nothing before the first tab', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager initial="a" onChange={onChange} />)
    swipe(getByTestId('content'), { to: [900, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('leaves a vertical scroll alone', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager onChange={onChange} />)
    swipe(getByTestId('content'), { from: [500, 600], to: [380, 100] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores swipes that start at the screen edge (browser back/forward)', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager onChange={onChange} />)
    swipe(getByTestId('content'), { from: [8, 300], to: [700, 300] })
    swipe(getByTestId('content'), { from: [995, 300], to: [300, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores swipes on sliders', () => {
    const onChange = vi.fn()
    const { getByLabelText } = render(
      <Pager onChange={onChange}><input type="range" aria-label="Volume" /></Pager>,
    )
    swipe(getByLabelText('Volume'), { to: [100, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores swipes inside a horizontal scroller', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(
      <Pager onChange={onChange}>
        <div data-testid="scroller" style={{ overflowX: 'auto' }}><span data-testid="inner">wide</span></div>
      </Pager>,
    )
    const scroller = getByTestId('scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 2000 })
    Object.defineProperty(scroller, 'clientWidth', { value: 300 })
    swipe(getByTestId('inner'), { to: [100, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores swipes on elements that opt out', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(
      <Pager onChange={onChange}><div data-no-tab-swipe data-testid="own">own gesture</div></Pager>,
    )
    swipe(getByTestId('own'), { to: [100, 300] })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('moves the open tab with the finger and shows its neighbours beside it', () => {
    const { getByTestId } = render(<Pager />)
    const el = getByTestId('content')
    fireEvent.touchStart(el, { touches: [{ clientX: 500, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 480, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 400, clientY: 302 }] })
    // Width falls back to the window's (1000) in jsdom.
    expect(getByTestId('pane-b').style.transform).toBe('translate3d(-80px, 0, 0)')
    expect(getByTestId('pane-c').style.transform).toBe('translate3d(920px, 0, 0)')
    expect(getByTestId('pane-c').style.opacity).toBe('1')
    expect(getByTestId('pane-a').style.transform).toBe('translate3d(-1080px, 0, 0)')
  })

  it('puts the panes back when the new tab renders', () => {
    const { getByTestId } = render(<Pager />)
    swipe(getByTestId('content'), { to: [100, 300] })
    expect(getByTestId('tab')).toHaveTextContent('c')
    for (const id of TABS) {
      expect(getByTestId(`pane-${id}`).style.transform).toBe('')
      expect(getByTestId(`pane-${id}`).style.opacity).toBe('')
    }
  })

  it('leaves vertical touchmoves to the browser and takes sideways ones', () => {
    const { getByTestId } = render(<Pager />)
    const el = getByTestId('content')
    fireEvent.touchStart(el, { touches: [{ clientX: 500, clientY: 300 }] })
    expect(fireEvent.touchMove(el, { touches: [{ clientX: 502, clientY: 280 }] })).toBe(true)
    expect(fireEvent.touchMove(el, { touches: [{ clientX: 505, clientY: 200 }] })).toBe(true)
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 505, clientY: 200 }], touches: [] })
    fireEvent.touchStart(el, { touches: [{ clientX: 500, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 480, clientY: 300 }] })
    expect(fireEvent.touchMove(el, { touches: [{ clientX: 300, clientY: 300 }] })).toBe(false)
  })

  it('ignores a second finger', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager onChange={onChange} />)
    const el = getByTestId('content')
    fireEvent.touchStart(el, { touches: [{ clientX: 500, clientY: 300 }, { clientX: 600, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 300 }, { clientX: 200, clientY: 300 }] })
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 100, clientY: 300 }], touches: [] })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('useTabSwipe, swiping again while it slides', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.innerWidth = 1000
  })
  afterEach(() => vi.useRealTimers())

  it('finishes the first switch and takes the new swipe', () => {
    const onChange = vi.fn()
    const { getByTestId } = render(<Pager initial="a" onChange={onChange} />)
    const el = getByTestId('content')
    fireEvent.touchStart(el, { touches: [{ clientX: 800, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 780, clientY: 300 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 300, clientY: 300 }] })
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 300, clientY: 300 }], touches: [] })
    act(() => { vi.advanceTimersByTime(50) }) // still sliding out
    swipe(getByTestId('pane-a'), { from: [800, 300], to: [200, 300] })
    expect(onChange.mock.calls.map(c => c[0])).toEqual(['b', 'c'])
    expect(getByTestId('tab')).toHaveTextContent('c')
  })
})
