import { render, fireEvent, act } from '@testing-library/react'
import { useState } from 'react'
import { useScrollPager } from './useScrollPager'
import { TabStack, TabPane } from '../components/TabPanes'

const TABS = ['a', 'b', 'c']
const W = 400

function Pager({ initial = 'a', onChange }) {
  const [tab, setTab] = useState(initial)
  const ref = useScrollPager({ tabs: TABS, activeTab: tab, onChange: id => { onChange?.(id); setTab(id) } })
  return (
    <div>
      <div data-testid="tab">{tab}</div>
      {TABS.map(id => <button key={id} onClick={() => setTab(id)}>{`tap ${id}`}</button>)}
      <TabStack ref={ref} paged>
        {TABS.map(id => (
          <TabPane key={id} tabId={id} paged active={tab === id} preload={false}>
            <p>{`content ${id}`}</p>
          </TabPane>
        ))}
      </TabStack>
    </div>
  )
}

// jsdom has no layout: give the stack a width and record scrollTo calls.
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return W } })
})
afterAll(() => {
  delete HTMLElement.prototype.clientWidth
})

const stackOf = container => container.querySelector('[data-tab]').parentElement

function scrollTo(stack, left, { end = true } = {}) {
  stack.scrollLeft = left
  fireEvent.scroll(stack)
  if (end) fireEvent(stack, new Event('scrollend'))
}

describe('useScrollPager', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('lays the panes side by side in a snapping sideways scroller', () => {
    const { container } = render(<Pager />)
    const stack = stackOf(container)
    expect(stack.className).toMatch(/snap-x/)
    expect(stack.className).toMatch(/snap-mandatory/)
    expect(stack.className).toMatch(/overflow-x-auto/)
    // Not-yet-built panes still hold their page.
    expect(stack.children).toHaveLength(3)
    for (const pane of stack.children) expect(pane.className).toMatch(/snap-start/)
  })

  it('opens the tab a swipe comes to rest on', () => {
    const { container, getByTestId } = render(<Pager />)
    scrollTo(stackOf(container), W)
    expect(getByTestId('tab')).toHaveTextContent('b')
    scrollTo(stackOf(container), 2 * W)
    expect(getByTestId('tab')).toHaveTextContent('c')
    scrollTo(stackOf(container), 0)
    expect(getByTestId('tab')).toHaveTextContent('a')
  })

  it('tells the tab bar how far it has scrolled, as it scrolls', () => {
    const { container } = render(<Pager />)
    const stack = stackOf(container)
    expect(stack.parentElement.style.getPropertyValue('--tab-pos')).toBe('0')
    scrollTo(stack, W * 0.4, { end: false })
    expect(stack.parentElement.style.getPropertyValue('--tab-pos')).toBe('0.4')
    scrollTo(stack, W * 1.25, { end: false })
    expect(stack.parentElement.style.getPropertyValue('--tab-pos')).toBe('1.25')
  })

  it('waits for the scroll to stop when the browser has no scrollend', () => {
    const { container, getByTestId } = render(<Pager />)
    const stack = stackOf(container)
    scrollTo(stack, W * 0.7, { end: false })
    act(() => { vi.advanceTimersByTime(50) })
    scrollTo(stack, W, { end: false })
    act(() => { vi.advanceTimersByTime(50) })
    expect(getByTestId('tab')).toHaveTextContent('a')
    act(() => { vi.advanceTimersByTime(200) })
    expect(getByTestId('tab')).toHaveTextContent('b')
  })

  it('does not switch while the finger is still down', () => {
    const { container, getByTestId } = render(<Pager />)
    const stack = stackOf(container)
    fireEvent.touchStart(stack, { touches: [{ clientX: 300, clientY: 300 }] })
    scrollTo(stack, W)
    act(() => { vi.advanceTimersByTime(500) })
    expect(getByTestId('tab')).toHaveTextContent('a')
    fireEvent.touchEnd(stack, { touches: [] })
    act(() => { vi.advanceTimersByTime(500) })
    expect(getByTestId('tab')).toHaveTextContent('b')
  })

  it('a small drag that springs back keeps the tab', () => {
    const onChange = vi.fn()
    const { container } = render(<Pager onChange={onChange} />)
    scrollTo(stackOf(container), W * 0.2)
    scrollTo(stackOf(container), 0)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('scrolls to a tab opened by a tap, smoothly', () => {
    const { container, getByText } = render(<Pager />)
    const stack = stackOf(container)
    stack.scrollTo = vi.fn()
    fireEvent.click(getByText('tap c'))
    expect(stack.scrollTo).toHaveBeenCalledWith({ left: 2 * W, behavior: 'smooth' })
  })

  it('starts on the open tab without animating', () => {
    const scrollToSpy = vi.fn()
    HTMLElement.prototype.scrollTo = scrollToSpy
    render(<Pager initial="b" />)
    expect(scrollToSpy).toHaveBeenCalledWith({ left: W, behavior: 'instant' })
    delete HTMLElement.prototype.scrollTo
  })

  it('does not scroll again after a swipe opened the tab', () => {
    const { container } = render(<Pager />)
    const stack = stackOf(container)
    stack.scrollTo = vi.fn()
    scrollTo(stack, W)
    expect(stack.scrollTo).not.toHaveBeenCalled()
  })

  it('only the open pane takes taps; the others stay visible for the swipe', () => {
    const { container } = render(<Pager />)
    scrollTo(stackOf(container), W) // builds b
    const [a, b] = stackOf(container).children
    expect(a.className).toMatch(/pointer-events-none/)
    expect(a.className).not.toMatch(/opacity-0/)
    expect(a).toHaveAttribute('inert')
    expect(b).not.toHaveAttribute('inert')
  })
})
