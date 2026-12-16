import { render, screen } from '@testing-library/react'
import { vi } from 'vitest'

// While the session loads, the app shows a spinner, not "Loading…" in an
// off-palette grey (#314).
vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({ session: null, loading: true, logout: vi.fn() }),
}))
vi.mock('./supabaseClient', () => ({ default: { auth: {} } }))

import App from './App'

it('shows a spinner while the session loads', () => {
  render(<App />)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(screen.queryByText(/loading/i)).toBeNull()
})
