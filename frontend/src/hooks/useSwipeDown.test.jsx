import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useRef } from 'react'
import useSwipeDown from './useSwipeDown'

function Sheet({ onDismiss, scrollTop = 0 }) {
  const ref = useRef(null)
  const scrollRef = useRef(null)
  const { offset, dragging } = useSwipeDown(ref, { onDismiss, scrollRef })
  return (
    <div ref={ref} data-testid="sheet" data-offset={offset} data-dragging={dragging ? 'yes' : 'no'}>
      <div ref={el => { scrollRef.current = el; if (el) el.scrollTop = scrollTop }} data-testid="scroll">
        <div data-testid="body">content</div>
        <div role="slider" aria-label="Volume" data-testid="slider" />
      </div>
    </div>
  )
}

const touch = (y, x = 100) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })

describe('useSwipeDown', () => {
  let now
  beforeEach(() => {
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })

  function drag(target, from, to, ms) {
    fireEvent.touchStart(target, touch(from))
    now += ms / 2
    fireEvent.touchMove(target, touch((from + to) / 2))
    now += ms / 2
    fireEvent.touchMove(target, touch(to))
    fireEvent.touchEnd(target, touch(to))
  }

  it('follows the finger while dragging down', () => {
    render(<Sheet onDismiss={vi.fn()} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(100))
    fireEvent.touchMove(body, touch(110))
    fireEvent.touchMove(body, touch(180))
    const sheet = screen.getByTestId('sheet')
    expect(Number(sheet.dataset.offset)).toBeGreaterThan(50)
    expect(sheet.dataset.dragging).toBe('yes')
  })

  it('dismisses after a long slow drag down', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    drag(screen.getByTestId('body'), 100, 320, 1000)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('dismisses after a short fast flick down', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    drag(screen.getByTestId('body'), 100, 160, 60)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('springs back after a short slow drag', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    drag(screen.getByTestId('body'), 100, 150, 800)
    expect(onDismiss).not.toHaveBeenCalled()
    const sheet = screen.getByTestId('sheet')
    expect(sheet.dataset.offset).toBe('0')
    expect(sheet.dataset.dragging).toBe('no')
  })

  it('does nothing while the content is scrolled down', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} scrollTop={200} />)
    drag(screen.getByTestId('body'), 100, 400, 300)
    expect(onDismiss).not.toHaveBeenCalled()
    expect(screen.getByTestId('sheet').dataset.offset).toBe('0')
  })

  it('ignores drags that start on a slider', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    drag(screen.getByTestId('slider'), 100, 400, 300)
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('ignores an upward drag (that is a scroll)', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    drag(screen.getByTestId('body'), 400, 100, 100)
    expect(onDismiss).not.toHaveBeenCalled()
    expect(screen.getByTestId('sheet').dataset.offset).toBe('0')
  })

  it('ignores a mostly sideways drag', () => {
    const onDismiss = vi.fn()
    render(<Sheet onDismiss={onDismiss} />)
    const body = screen.getByTestId('body')
    fireEvent.touchStart(body, touch(100, 100))
    fireEvent.touchMove(body, touch(115, 200))
    fireEvent.touchMove(body, touch(300, 260))
    act(() => { fireEvent.touchEnd(body, touch(300, 260)) })
    expect(onDismiss).not.toHaveBeenCalled()
  })
})
