import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import StatusBanner from './StatusBanner'

describe('StatusBanner', () => {
  it('renders nothing when all is well', () => {
    const { container } = render(<StatusBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says offline first, since nothing else matters then', () => {
    render(<StatusBanner offline rateLimited spotifyDown />)
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i)
    expect(screen.getByRole('status')).not.toHaveTextContent(/rate/i)
  })

  it('reports Spotify being down', () => {
    render(<StatusBanner spotifyDown />)
    expect(screen.getByRole('status')).toHaveTextContent(/spotify isn.t responding/i)
  })

  it('reports rate limiting', () => {
    render(<StatusBanner rateLimited />)
    expect(screen.getByRole('status')).toHaveTextContent(/rate-limiting/i)
  })
})
