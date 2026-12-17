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
  // Tabs keep the display face (Alex: it has flavor), now a semi-condensed
  // one that isn't stretched tall, shared with the page titles.
  it('uses the display font in caps', () => {
    render(<TabBar tabs={[{ id: 'a', label: 'Added' }, { id: 'b', label: 'Played' }]} activeTab="a" onTabChange={() => {}} />)
    const tab = screen.getByRole('tab', { name: 'Added' })
    expect(tab.className).toMatch(/font-display/)
    expect(tab.className).toMatch(/\buppercase\b/)
  })
})

describe('TabBar — underline (#326)', () => {
  const tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]

  it('one underline, a tab wide, under the open tab unless a pager moves it', () => {
    render(<TabBar tabs={tabs} activeTab="b" onTabChange={() => {}} />)
    const line = screen.getByTestId('tab-indicator')
    expect(line.style.width).toBe(`${100 / 3}%`)
    expect(line.style.transform).toBe('translateX(calc(var(--tab-pos, 1) * 100%))')
  })
})

describe('TabBar — label highlight follows the pager (#350)', () => {
  const tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]

  it('mixes each label between bright and dim by its distance from --tab-pos', () => {
    render(<TabBar tabs={tabs} activeTab="b" onTabChange={() => {}} />)
    const c = screen.getByRole('tab', { name: 'C' }).style.color
    expect(c).toContain('color-mix(in srgb, var(--color-text)')
    expect(c).toContain('var(--tab-pos, 1) - 2')
    expect(c).toContain('var(--color-text-dim)')
  })

  it('tapping the open tab again scrolls its pane to the top (#343)', async () => {
    const onChange = vi.fn()
    render(
      <div>
        <TabBar tabs={[{ id: 'one', label: 'One' }, { id: 'two', label: 'Two' }]} activeTab="two" onTabChange={onChange} />
        <div data-tab="two" data-testid="pane" />
      </div>,
    )
    const el = screen.getByTestId('pane')
    let top = 300
    Object.defineProperty(el, 'scrollTop', { get: () => top, set: v => { top = v }, configurable: true })
    el.scrollTo = ({ top: t }) => { top = t }
    await userEvent.click(screen.getByRole('tab', { name: 'One' }))
    expect(top).toBe(300)
    await userEvent.click(screen.getByRole('tab', { name: 'Two' }))
    expect(top).toBe(0)
  })
})
