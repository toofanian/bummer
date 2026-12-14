import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import CollectionsViewToggle from './CollectionsViewToggle'

describe('CollectionsViewToggle', () => {
  it('offers Yours, Genres and Decades, with no counts', () => {
    render(<CollectionsViewToggle activeView="yours" onViewChange={() => {}} />)
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Yours', 'Genres', 'Decades'])
    expect(screen.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true')
  })

  it('switches view', async () => {
    const onViewChange = vi.fn()
    render(<CollectionsViewToggle activeView="yours" onViewChange={onViewChange} />)
    await userEvent.click(screen.getByRole('tab', { name: 'Decades' }))
    expect(onViewChange).toHaveBeenCalledWith('decades')
  })
})
