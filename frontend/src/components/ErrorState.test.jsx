import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ErrorState from './ErrorState'
import { ApiError } from '../errors'

describe('ErrorState', () => {
  it('shows friendly copy for the error, not the raw message', () => {
    render(<ErrorState error={new ApiError({ status: 502, code: 'spotify_unavailable', detail: 'Library sync failed (502)' })} />)
    expect(screen.getByRole('heading')).toHaveTextContent(/spotify isn.t responding/i)
    expect(screen.queryByText(/502/)).not.toBeInTheDocument()
  })

  it('offers Retry and shows progress while retrying', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<ErrorState error={new TypeError('Failed to fetch')} onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    rerender(<ErrorState error={new TypeError('Failed to fetch')} onRetry={onRetry} retrying />)
    expect(screen.getByRole('button', { name: /trying/i })).toBeDisabled()
  })

  it('accepts a kind instead of an error and extra actions', () => {
    const onSignOut = vi.fn()
    render(<ErrorState kind="server" secondaryAction={{ label: 'Sign out', onClick: onSignOut }} />)
    expect(screen.getByRole('heading')).toHaveTextContent(/our end/i)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalled()
  })
})

describe('ErrorState look (#314)', () => {
  it('uses real buttons in sentence case, not tiny tracked caps', () => {
    render(<ErrorState error={new Error('x')} onRetry={() => {}} secondaryAction={{ label: 'Sign out', onClick: () => {} }} />)
    for (const name of ['Try again', 'Sign out']) {
      const b = screen.getByRole('button', { name })
      expect(b.className).not.toMatch(/\buppercase\b|tracking-/)
      expect(b.className).toMatch(/h-11/)
    }
  })
})
