import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import PinnedHeader from './PinnedHeader'

describe('PinnedHeader', () => {
  it('appears and goes at once, with no fade or slide (#549)', () => {
    const { rerender } = render(<PinnedHeader testId="ph" shown={false} title="Name" />)
    const el = screen.getByTestId('ph')
    expect(el).toHaveClass('invisible')
    rerender(<PinnedHeader testId="ph" shown title="Name" />)
    expect(el).not.toHaveClass('invisible')
    expect(el.className).not.toMatch(/transition|opacity-|translate-/)
    rerender(<PinnedHeader testId="ph" shown={false} title="Name" />)
    expect(el).toHaveClass('invisible')
    expect(el.className).not.toMatch(/transition|opacity-|translate-/)
  })
})
