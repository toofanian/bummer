import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ErrorBoundary from './ErrorBoundary'

function Boom() {
  throw new Error('render crash')
}

describe('ErrorBoundary', () => {
  let errSpy
  beforeEach(() => { errSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => errSpy.mockRestore())

  it('renders children when nothing breaks', () => {
    render(<ErrorBoundary><p>fine</p></ErrorBoundary>)
    expect(screen.getByText('fine')).toBeInTheDocument()
  })

  it('shows a recover screen instead of a blank page', () => {
    const onReload = vi.fn()
    render(<ErrorBoundary onReload={onReload}><Boom /></ErrorBoundary>)
    expect(screen.getByRole('heading')).toHaveTextContent(/something went wrong/i)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(onReload).toHaveBeenCalled()
  })

  it('can clear the saved library cache before reloading', () => {
    const onReload = vi.fn()
    localStorage.setItem('bsi_albums_cache', '{"albums":[]}')
    render(<ErrorBoundary onReload={onReload}><Boom /></ErrorBoundary>)
    fireEvent.click(screen.getByRole('button', { name: /clear saved data/i }))
    expect(localStorage.getItem('bsi_albums_cache')).toBeNull()
    expect(onReload).toHaveBeenCalled()
  })
})
