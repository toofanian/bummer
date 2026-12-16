import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TabBar from './TabBar'

describe('TabBar', () => {
  const tabs = [
    { id: 'one', label: 'One' },
    { id: 'two', label: 'Two' },
    { id: 'three', label: 'Three' },
  ]

  it('renders all tabs', () => {
    render(<TabBar tabs={tabs} activeTab="one" onTabChange={() => {}} />)
    expect(screen.getByRole('tab', { name: 'One' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Two' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Three' })).toBeInTheDocument()
  })

  it('marks active tab with aria-selected', () => {
    render(<TabBar tabs={tabs} activeTab="two" onTabChange={() => {}} />)
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'false')
  })

  it('calls onTabChange when tab clicked', async () => {
    const onChange = vi.fn()
    render(<TabBar tabs={tabs} activeTab="one" onTabChange={onChange} />)
    await userEvent.click(screen.getByRole('tab', { name: 'Three' }))
    expect(onChange).toHaveBeenCalledWith('three')
  })
})

describe('TabBar — labels', () => {
  it('shows just the label, with no count', () => {
    render(
      <TabBar
        tabs={[{ id: 'albums', label: 'Albums' }, { id: 'x', label: 'X' }]}
        activeTab="albums"
        onTabChange={() => {}}
      />,
    )
    expect(screen.getByRole('tab', { name: /albums/i }).textContent).toBe('Albums')
    expect(document.querySelector('[data-testid="tab-count"]')).toBeNull()
  })
})

describe('TabBar — type (#314)', () => {
  // Tabs are controls, not headings: body type in title case, never the
  // condensed display caps.
  it('uses the body font in title case, not condensed display caps', () => {
    render(<TabBar tabs={[{ id: 'a', label: 'Added' }, { id: 'b', label: 'Played' }]} activeTab="a" onTabChange={() => {}} />)
    const tab = screen.getByRole('tab', { name: 'Added' })
    expect(tab.className).not.toMatch(/font-display/)
    expect(tab.className).not.toMatch(/\buppercase\b/)
    expect(tab.className).toMatch(/font-semibold/)
  })
})
