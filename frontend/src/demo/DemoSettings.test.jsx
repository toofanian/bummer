import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import DemoSettings from './DemoSettings'

function actions(overrides = {}) {
  return {
    reset: vi.fn(),
    onboarding: vi.fn(),
    newAccount: vi.fn(),
    realLogin: vi.fn(),
    simulation: 'none',
    setSimulation: vi.fn(),
    ...overrides,
  }
}

describe('DemoSettings (#281)', () => {
  it('shows a Demo data section with the old badge controls', () => {
    render(<DemoSettings actions={actions()} />)
    expect(screen.getByRole('heading', { name: 'Demo data' })).toBeInTheDocument()
    for (const name of ['Reset', 'Onboarding', 'Real login']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('combobox', { name: 'Simulate a failure' })).toHaveValue('none')
  })

  it('runs each control', () => {
    const a = actions()
    render(<DemoSettings actions={a} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    fireEvent.click(screen.getByRole('button', { name: 'Onboarding' }))
    fireEvent.click(screen.getByRole('button', { name: 'Real login' }))
    expect(a.reset).toHaveBeenCalled()
    expect(a.onboarding).toHaveBeenCalled()
    expect(a.realLogin).toHaveBeenCalled()
  })

  it('starts a brand-new account (#397)', () => {
    const a = actions()
    render(<DemoSettings actions={a} />)
    fireEvent.click(screen.getByRole('button', { name: 'New account' }))
    expect(a.newAccount).toHaveBeenCalled()
  })

  it('picks a simulated failure', () => {
    const a = actions({ simulation: 'slow' })
    render(<DemoSettings actions={a} />)
    const select = screen.getByRole('combobox', { name: 'Simulate a failure' })
    expect(select).toHaveValue('slow')
    fireEvent.change(select, { target: { value: 'offline' } })
    expect(a.setSimulation).toHaveBeenCalledWith('offline')
  })
})

describe('DemoSettings on desktop (#373)', () => {
  it('gives each control a short button on the right', async () => {
    const { SettingsLayout } = await import('../components/SettingsList')
    const a = actions()
    render(<SettingsLayout desktop><DemoSettings actions={a} /></SettingsLayout>)
    expect(screen.getByRole('heading', { name: 'Demo data' }).className).toMatch(/font-display/)
    expect(screen.getByRole('button', { name: 'Reset' })).toHaveTextContent(/^Reset$/)
    expect(screen.getByRole('button', { name: 'Real login' })).toHaveTextContent(/^Sign in$/)
    fireEvent.click(screen.getByRole('button', { name: 'Onboarding' }))
    expect(a.onboarding).toHaveBeenCalled()
    expect(screen.getByRole('combobox', { name: 'Simulate a failure' })).toHaveValue('none')
  })

  it('has no explanatory footer copy', () => {
    render(<DemoSettings actions={actions()} />)
    expect(screen.queryByText(/made-up data/i)).not.toBeInTheDocument()
  })
})

describe('DemoSettings on beta (#418)', () => {
  it('in the real account, offers only the switch to the demo account', () => {
    const a = actions({ beta: true, active: false, enterDemo: vi.fn() })
    render(<DemoSettings actions={a} />)
    for (const name of ['Reset', 'Onboarding', 'Real login', 'Your account']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('combobox', { name: 'Simulate a failure' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Demo account' }))
    expect(a.enterDemo).toHaveBeenCalled()
  })

  it('in the demo, has the demo controls and a way back to the real account', () => {
    const a = actions({ beta: true, active: true, exitDemo: vi.fn() })
    render(<DemoSettings actions={a} />)
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Onboarding' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Simulate a failure' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Real login' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Demo account' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Your account' }))
    expect(a.exitDemo).toHaveBeenCalled()
  })
})
