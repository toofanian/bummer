import { render, screen } from '@testing-library/react'
import NowPlayingBadge from './NowPlayingBadge'

describe('NowPlayingBadge', () => {
  it('renders an animated equalizer labelled "Now playing"', () => {
    render(<NowPlayingBadge />)
    const badge = screen.getByRole('img', { name: 'Now playing' })
    expect(badge).toHaveClass('now-playing-badge')
    expect(badge).not.toHaveClass('is-paused')
    expect(badge.querySelectorAll('.eq-bar').length).toBe(3)
  })

  it('stays visible with static bars when paused', () => {
    render(<NowPlayingBadge paused />)
    const badge = screen.getByRole('img', { name: 'Paused' })
    expect(badge).toHaveClass('now-playing-badge', 'is-paused')
    expect(badge.querySelectorAll('.eq-bar').length).toBe(3)
  })

  it('passes through a className for positioning', () => {
    render(<NowPlayingBadge className="absolute bottom-1 right-1" />)
    expect(screen.getByRole('img', { name: 'Now playing' })).toHaveClass('absolute', 'bottom-1', 'right-1')
  })
})
