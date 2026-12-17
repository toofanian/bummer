import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useLongPress } from './useLongPress'

function Tile({ onLongPress, onClick }) {
  const press = useLongPress(onLongPress)
  return <div data-testid="tile" onClick={onClick} {...press}>tile <span data-testid="inner">x</span></div>
}

const down = (el, opts = {}) => fireEvent.pointerDown(el, { pointerType: 'touch', button: 0, clientX: 50, clientY: 50, ...opts })

describe('useLongPress', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('fires after holding a touch still, with the pressed element', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    act(() => { vi.advanceTimersByTime(300) })
    expect(onLongPress).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(300) })
    expect(onLongPress).toHaveBeenCalledWith(tile, tile)
  })

  it('passes the element under the finger, for a list that handles its rows', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    down(screen.getByTestId('inner'))
    act(() => { vi.advanceTimersByTime(600) })
    expect(onLongPress).toHaveBeenCalledWith(screen.getByTestId('tile'), screen.getByTestId('inner'))
  })

  it('does not fire for a short tap, and the tap still clicks', () => {
    const onLongPress = vi.fn()
    const onClick = vi.fn()
    render(<Tile onLongPress={onLongPress} onClick={onClick} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    act(() => { vi.advanceTimersByTime(150) })
    fireEvent.pointerUp(tile)
    fireEvent.click(tile)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onLongPress).not.toHaveBeenCalled()
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('is cancelled when the finger moves (a scroll or a swipe)', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    fireEvent.pointerMove(tile, { clientX: 50, clientY: 80 })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onLongPress).not.toHaveBeenCalled()
  })

  it('is cancelled when the browser takes the touch over for scrolling', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    fireEvent.pointerCancel(tile)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onLongPress).not.toHaveBeenCalled()
  })

  it('swallows the click that ends a long press, but not the next tap', () => {
    const onClick = vi.fn()
    render(<Tile onLongPress={vi.fn()} onClick={onClick} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    act(() => { vi.advanceTimersByTime(600) })
    fireEvent.pointerUp(tile)
    fireEvent.click(tile)
    expect(onClick).not.toHaveBeenCalled()
    down(tile)
    fireEvent.pointerUp(tile)
    fireEvent.click(tile)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('a mouse press never fires; a right click opens it instead of the browser menu', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    const tile = screen.getByTestId('tile')
    down(tile, { pointerType: 'mouse' })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onLongPress).not.toHaveBeenCalled()
    const ev = fireEvent.contextMenu(tile)
    expect(ev).toBe(false) // default prevented
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('fires once when the browser also sends contextmenu for the same touch (Android)', () => {
    const onLongPress = vi.fn()
    render(<Tile onLongPress={onLongPress} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    act(() => { vi.advanceTimersByTime(600) })
    fireEvent.contextMenu(tile)
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('returns no handlers without a callback', () => {
    const onClick = vi.fn()
    render(<Tile onClick={onClick} />)
    const tile = screen.getByTestId('tile')
    down(tile)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(fireEvent.contextMenu(tile)).toBe(true)
  })
})
