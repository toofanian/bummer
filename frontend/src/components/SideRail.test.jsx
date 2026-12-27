import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SideRail from './SideRail'

describe('SideRail (#281)', () => {
  it('shows Home, Library, Tags and Digest, then Settings at the bottom (#354)', () => {
    render(<SideRail active="home" onChange={vi.fn()} />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav).toBeInTheDocument()
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Home', 'Library', 'Tags', 'Digest', 'Settings'])
  })

  it('shows a small plain label under each icon', () => {
    render(<SideRail active="home" onChange={vi.fn()} />)
    for (const name of ['Home', 'Library', 'Tags', 'Digest', 'Settings']) {
      expect(screen.getByRole('button', { name })).toHaveTextContent(name)
    }
  })

  it('highlights the active item in amber and marks it current', () => {
    render(<SideRail active="library" onChange={vi.fn()} />)
    const lib = screen.getByRole('button', { name: 'Library' })
    expect(lib.className).toContain('text-accent')
    expect(lib).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Home' }).className).not.toContain('text-accent')
  })

  it('reports the picked item', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SideRail active="home" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(onChange).toHaveBeenCalledWith('settings')
  })

  it('pulses the Library label while syncing', () => {
    render(<SideRail active="home" onChange={vi.fn()} syncing />)
    expect(screen.getByText('Library').className).toContain('animate-pulse')
  })
})
