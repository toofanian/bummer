import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import Notices from './Notices'
import { notify } from '../notices'

describe('Notices', () => {
  afterEach(() => vi.useRealTimers())

  it('shows a notice and hides it after its duration', () => {
    vi.useFakeTimers()
    render(<Notices />)
    act(() => { notify("Couldn't save that change", { durationMs: 1000 }) })
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't save that change")
    act(() => { vi.advanceTimersByTime(1001) })
    expect(screen.queryByText("Couldn't save that change")).not.toBeInTheDocument()
  })

  it('runs the action and dismisses', () => {
    const onClick = vi.fn()
    render(<Notices />)
    act(() => { notify('Sync failed', { action: { label: 'Retry', onClick } }) })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onClick).toHaveBeenCalled()
    expect(screen.queryByText('Sync failed')).not.toBeInTheDocument()
  })

  it('can be dismissed', () => {
    render(<Notices />)
    act(() => { notify('Hello') })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Hello')).not.toBeInTheDocument()
  })

  it('replaces a notice with the same key instead of stacking', () => {
    render(<Notices />)
    act(() => {
      notify('One', { key: 'k' })
      notify('Two', { key: 'k' })
    })
    expect(screen.queryByText('One')).not.toBeInTheDocument()
    expect(screen.getByText('Two')).toBeInTheDocument()
  })

  it('keeps at most three notices', () => {
    render(<Notices />)
    act(() => { ['a', 'b', 'c', 'd'].forEach(t => notify(t)) })
    expect(screen.queryByText('a')).not.toBeInTheDocument()
    expect(screen.getByText('d')).toBeInTheDocument()
  })
})

describe('Notices look (#314)', () => {
  it('toasts are rounded with a sentence-case accent action, not tracked caps', async () => {
    const { notify } = await import('../notices')
    render(<Notices />)
    act(() => { notify('Saved.', { action: { label: 'Undo', onClick: () => {} } }) })
    const action = screen.getByRole('button', { name: 'Undo' })
    expect(action.className).not.toMatch(/uppercase|tracking/)
    expect(action.className).toMatch(/text-accent/)
    expect(screen.getByRole('status').className).toMatch(/rounded-xl/)
  })
})
