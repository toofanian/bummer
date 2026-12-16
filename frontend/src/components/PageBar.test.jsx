import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PageBar from './PageBar'

// #310: the bar matches the restyle: the page name in the display font, and
// Back as an amber chevron with a small uppercase label.
describe('PageBar', () => {
  it('sets the page name in the display font, like the Home and Digest headings', () => {
    render(<PageBar title="Label info" onBack={vi.fn()} />)
    const title = screen.getByText('Label info')
    expect(title).toHaveClass('font-display', 'uppercase', 'text-[19px]')
    expect(title).not.toHaveClass('font-mono')
  })

  it('shows Back as an amber chevron with a small uppercase label', () => {
    render(<PageBar title="Album info" backLabel="Library" onBack={vi.fn()} />)
    const back = screen.getByRole('button', { name: 'Back' })
    expect(back).toHaveTextContent('Library')
    expect(back).toHaveClass('font-mono', 'uppercase')
    expect(back.querySelector('svg')).toHaveClass('text-accent')
  })
})
