import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { TabStack, TabPane } from './TabPanes'

// Tab screens stay mounted after their first visit and are only hidden when
// another tab is open, so switching back never rebuilds the screen (#295).
function Stack({ active, visits }) {
  return (
    <TabStack>
      {['a', 'b'].map(id => (
        <TabPane key={id} active={active === id}>
          <p data-testid={`pane-${id}`} onClick={() => visits?.push(id)}>{id}</p>
        </TabPane>
      ))}
    </TabStack>
  )
}

describe('TabPane (#295)', () => {
  it('does not mount a tab that has never been opened', () => {
    render(<Stack active="a" />)
    expect(screen.getByTestId('pane-a')).toBeInTheDocument()
    expect(screen.queryByTestId('pane-b')).not.toBeInTheDocument()
  })

  it('keeps the same screen mounted when switching away and back', () => {
    const { rerender } = render(<Stack active="a" />)
    const first = screen.getByTestId('pane-a')
    rerender(<Stack active="b" />)
    rerender(<Stack active="a" />)
    expect(screen.getByTestId('pane-a')).toBe(first)
  })

  it('hides an inactive tab without removing it, and takes it out of reach', () => {
    const { rerender } = render(<Stack active="a" />)
    rerender(<Stack active="b" />)
    const hidden = screen.getByTestId('pane-a').parentElement
    expect(hidden.className).toContain('opacity-0')
    expect(hidden.className).toContain('pointer-events-none')
    // Not visibility: it is inherited, so transitions inside would animate it
    // and leave a blank frame on each switch.
    expect(hidden.className).not.toContain('invisible')
    expect(hidden).toHaveAttribute('inert')
    expect(hidden).toHaveAttribute('aria-hidden', 'true')
    const shown = screen.getByTestId('pane-b').parentElement
    expect(shown.className).not.toContain('opacity-0')
    expect(shown).not.toHaveAttribute('inert')
    expect(shown).not.toHaveAttribute('aria-hidden')
  })

  it('stacks every pane in one grid cell, so a hidden one keeps its size and scroll', () => {
    const { container, rerender } = render(<Stack active="a" />)
    rerender(<Stack active="b" />)
    expect(container.firstChild.className).toMatch(/\bgrid\b/)
    for (const id of ['a', 'b']) {
      expect(screen.getByTestId(`pane-${id}`).parentElement.className).toContain('[grid-area:1/1]')
    }
  })
})

// The first open of a tab flashed too (#295): its screen was only built on
// that tap. Every pane is built ahead, hidden, once the browser is idle.
describe('TabPane warm-up (#295)', () => {
  afterEach(() => { vi.useRealTimers() })

  it('builds the tabs not yet opened, hidden, once the app is idle', async () => {
    vi.useFakeTimers()
    const idle = window.requestIdleCallback
    window.requestIdleCallback = undefined
    try {
      render(<Stack active="a" />)
      expect(screen.queryByTestId('pane-b')).not.toBeInTheDocument()
      await act(async () => { vi.advanceTimersByTime(2000) })
      const b = screen.getByTestId('pane-b')
      expect(b.parentElement).toHaveAttribute('inert')
      expect(b.parentElement.className).toContain('opacity-0')
    } finally {
      window.requestIdleCallback = idle
    }
  })

  it('uses requestIdleCallback when the browser has it', async () => {
    const callbacks = []
    const idle = window.requestIdleCallback
    const cancel = window.cancelIdleCallback
    window.requestIdleCallback = vi.fn(cb => { callbacks.push(cb); return callbacks.length })
    window.cancelIdleCallback = vi.fn()
    try {
      render(<Stack active="a" />)
      expect(screen.queryByTestId('pane-b')).not.toBeInTheDocument()
      await act(async () => { callbacks.forEach(cb => cb()) })
      expect(screen.getByTestId('pane-b')).toBeInTheDocument()
    } finally {
      window.requestIdleCallback = idle
      window.cancelIdleCallback = cancel
    }
  })

  it('can be told not to warm up', async () => {
    vi.useFakeTimers()
    render(
      <TabStack>
        <TabPane active><p>a</p></TabPane>
        <TabPane active={false} preload={false}><p data-testid="cold">b</p></TabPane>
      </TabStack>
    )
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(screen.queryByTestId('cold')).not.toBeInTheDocument()
  })
})

// A screen built ahead in the background must never break the app: it was
// never opened, so a crash there is dropped and the tab is built afresh when
// it is opened (#295).
describe('TabPane crash while built ahead (#295)', () => {
  afterEach(() => { vi.useRealTimers() })

  it('drops a hidden pane that crashes, and builds it again when opened', async () => {
    vi.useFakeTimers()
    const idle = window.requestIdleCallback
    window.requestIdleCallback = undefined
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    let crash = true
    function Fragile() {
      if (crash) throw new Error('boom')
      return <p data-testid="fragile">ok</p>
    }
    const view = active => (
      <TabStack>
        <TabPane active={active === 'a'}><p data-testid="pane-a">a</p></TabPane>
        <TabPane active={active === 'b'}><Fragile /></TabPane>
      </TabStack>
    )
    try {
      const { rerender } = render(view('a'))
      await act(async () => { vi.advanceTimersByTime(2000) })
      expect(screen.getByTestId('pane-a')).toBeInTheDocument()
      crash = false
      rerender(view('b'))
      expect(screen.getByTestId('fragile')).toBeInTheDocument()
    } finally {
      window.requestIdleCallback = idle
      err.mockRestore()
    }
  })
})

