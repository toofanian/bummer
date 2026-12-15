import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import BottomSheet from './BottomSheet'

describe('BottomSheet', () => {
  it('has a drag bar and a centered title, and no close or done button', () => {
    render(<BottomSheet title="Tags" onClose={() => {}}><p>body</p></BottomSheet>)
    const sheet = screen.getByRole('dialog', { name: 'Tags' })
    expect(screen.getByTestId('sheet-grabber')).toBeInTheDocument()
    expect(sheet).toHaveTextContent('body')
    expect(screen.queryByRole('button', { name: /close|done/i })).not.toBeInTheDocument()
  })

  it('starts at the given top offset', () => {
    render(<BottomSheet title="Tags" top={120} onClose={() => {}}>x</BottomSheet>)
    expect(screen.getByRole('dialog')).toHaveStyle({ top: '120px' })
  })

  it('covers the whole page, above the sheet too, with a layer that blocks touches and drags', () => {
    render(<BottomSheet title="Tags" top={120} onClose={() => {}}>x</BottomSheet>)
    const scrim = screen.getByTestId('sheet-scrim')
    expect(scrim).toHaveClass('inset-0', 'touch-none')
    const move = new Event('touchmove', { bubbles: true, cancelable: true })
    scrim.dispatchEvent(move)
    expect(move.defaultPrevented).toBe(true)
    const onSheet = new Event('touchmove', { bubbles: true, cancelable: true })
    screen.getByText('x').dispatchEvent(onSheet)
    expect(onSheet.defaultPrevented).toBe(true)
  })

  it('closes on a tap outside', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes when dragged down far enough, not on a short drag', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    const grabber = screen.getByTestId('sheet-drag-area')
    fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 130, pointerId: 1 })
    fireEvent.pointerUp(grabber, { clientY: 130, pointerId: 1 })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 260, pointerId: 1 })
    fireEvent.pointerUp(grabber, { clientY: 260, pointerId: 1 })
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes on Escape', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.keyDown(document, { key: 'Escape' })
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('after a pick (open false) holds a moment, slides down, then calls onClose', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    rerender(<BottomSheet title="Tags" open={false} onClose={onClose}>x</BottomSheet>)
    expect(onClose).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(screen.getByRole('dialog').style.transform).toBe('translateY(100%)'))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })
})
