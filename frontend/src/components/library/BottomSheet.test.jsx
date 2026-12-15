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

  it('closes on a tap outside', () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes when dragged down far enough, not on a short drag', () => {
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
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
