import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act, renderHook } from '@testing-library/react'
import { createTapCounter, useDemoMenu } from './secretMenu'
import DemoMenu from './DemoMenu'

const mobile = vi.hoisted(() => ({ value: true }))
vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: () => mobile.value }))

describe('createTapCounter (secret demo menu)', () => {
  it('fires on the fifth quick tap', () => {
    let t = 0
    const tap = createTapCounter({ now: () => t })
    const results = []
    for (let i = 0; i < 5; i++) { results.push(tap()); t += 300 }
    expect(results).toEqual([false, false, false, false, true])
  })

  it('starts over after a pause', () => {
    let t = 0
    const tap = createTapCounter({ now: () => t })
    for (let i = 0; i < 4; i++) { tap(); t += 300 }
    t += 2000
    expect(tap()).toBe(false)
    for (let i = 0; i < 3; i++) { t += 300; expect(tap()).toBe(false) }
    t += 300
    expect(tap()).toBe(true)
  })

  it('starts over once it fires', () => {
    let t = 0
    const tap = createTapCounter({ now: () => t })
    for (let i = 0; i < 5; i++) { tap(); t += 100 }
    expect(tap()).toBe(false)
  })
})

describe('useDemoMenu', () => {
  it('opens after five taps on Settings, and only Settings taps count', () => {
    let t = 0
    const { result } = renderHook(() => useDemoMenu({ enabled: true, now: () => t }))
    act(() => { for (let i = 0; i < 4; i++) { result.current.onTab('settings'); t += 200 } })
    act(() => { result.current.onTab('home'); t += 200 })
    act(() => { result.current.onTab('settings'); t += 200 })
    expect(result.current.open).toBe(false)
    act(() => { for (let i = 0; i < 4; i++) { result.current.onTab('settings'); t += 200 } })
    expect(result.current.open).toBe(true)
  })

  it('closes when another tab is picked, or with close()', () => {
    let t = 0
    const { result } = renderHook(() => useDemoMenu({ enabled: true, now: () => t }))
    act(() => { for (let i = 0; i < 5; i++) { result.current.onTab('settings'); t += 200 } })
    act(() => result.current.onTab('library'))
    expect(result.current.open).toBe(false)
    act(() => { for (let i = 0; i < 5; i++) { result.current.onTab('settings'); t += 200 } })
    act(() => result.current.close())
    expect(result.current.open).toBe(false)
  })

  it('never opens when demo mode is off', () => {
    let t = 0
    const { result } = renderHook(() => useDemoMenu({ enabled: false, now: () => t }))
    act(() => { for (let i = 0; i < 10; i++) { result.current.onTab('settings'); t += 100 } })
    expect(result.current.open).toBe(false)
  })
})

describe('DemoMenu', () => {
  const actions = { reset: vi.fn(), onboarding: vi.fn(), realLogin: vi.fn(), simulation: 'none', setSimulation: vi.fn() }

  it('shows the demo controls under a Demo data bar with Back', () => {
    const onClose = vi.fn()
    render(<DemoMenu onClose={onClose} actions={actions} />)
    expect(screen.getByTestId('page-bar')).toHaveTextContent('Demo data')
    expect(screen.queryByRole('heading', { name: 'Demo data' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Simulate a failure' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('uses the Settings rows on desktop: two columns, no section title (#273)', () => {
    mobile.value = false
    render(<DemoMenu onClose={() => {}} actions={actions} />)
    expect(screen.queryByRole('heading', { name: 'Demo data' })).not.toBeInTheDocument()
    const reset = screen.getByRole('button', { name: 'Reset' })
    expect(reset).toHaveTextContent(/^Reset$/)
    expect(reset.closest('.grid-cols-2')).not.toBeNull()
    mobile.value = true
  })
})
