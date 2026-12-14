import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useAlbumDetailsGesture } from './useAlbumDetailsGesture'

function Tile({ onShowDetails, onPlay }) {
  const gesture = useAlbumDetailsGesture(onShowDetails ? () => onShowDetails('a1') : null)
  return <div data-testid="tile" {...gesture} onClick={onPlay}>tile</div>
}

describe('useAlbumDetailsGesture', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('long-press opens details and suppresses the following click', () => {
    const onShowDetails = vi.fn()
    const onPlay = vi.fn()
    render(<Tile onShowDetails={onShowDetails} onPlay={onPlay} />)
    const tile = screen.getByTestId('tile')
    fireEvent.pointerDown(tile, { clientX: 0, clientY: 0 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(onShowDetails).toHaveBeenCalledWith('a1')
    fireEvent.pointerUp(tile)
    fireEvent.click(tile)
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('a short tap plays and does not open details', () => {
    const onShowDetails = vi.fn()
    const onPlay = vi.fn()
    render(<Tile onShowDetails={onShowDetails} onPlay={onPlay} />)
    const tile = screen.getByTestId('tile')
    fireEvent.pointerDown(tile, { clientX: 0, clientY: 0 })
    act(() => { vi.advanceTimersByTime(100) })
    fireEvent.pointerUp(tile)
    fireEvent.click(tile)
    act(() => { vi.advanceTimersByTime(600) })
    expect(onPlay).toHaveBeenCalled()
    expect(onShowDetails).not.toHaveBeenCalled()
  })

  it('moving the finger (scrolling) cancels the long-press', () => {
    const onShowDetails = vi.fn()
    render(<Tile onShowDetails={onShowDetails} onPlay={vi.fn()} />)
    const tile = screen.getByTestId('tile')
    fireEvent.pointerDown(tile, { clientX: 0, clientY: 0 })
    fireEvent.pointerMove(tile, { clientX: 0, clientY: 30 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(onShowDetails).not.toHaveBeenCalled()
  })

  it('right-click opens details and prevents the browser menu', () => {
    const onShowDetails = vi.fn()
    render(<Tile onShowDetails={onShowDetails} onPlay={vi.fn()} />)
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    screen.getByTestId('tile').dispatchEvent(evt)
    expect(onShowDetails).toHaveBeenCalledWith('a1')
    expect(evt.defaultPrevented).toBe(true)
  })

  it('does nothing without a handler', () => {
    const onPlay = vi.fn()
    render(<Tile onPlay={onPlay} />)
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    screen.getByTestId('tile').dispatchEvent(evt)
    expect(evt.defaultPrevented).toBe(false)
    fireEvent.click(screen.getByTestId('tile'))
    expect(onPlay).toHaveBeenCalled()
  })
})
