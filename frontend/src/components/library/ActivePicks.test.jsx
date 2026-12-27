import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ActivePicks } from './LibraryFilter'

const labelOf = p => p.id
const picks = n => Array.from({ length: n }, (_, i) => ({ kind: 'tag', id: `t${i}` }))

describe('ActivePicks (#439)', () => {
  it('shows the newest pick first and scrolls back to the start when one is added', () => {
    const { rerender } = render(<ActivePicks picks={picks(2)} labelOf={labelOf} onRemove={() => {}} />)
    const list = screen.getByRole('list', { name: 'Active filters' })
    list.scrollTo = vi.fn()
    rerender(<ActivePicks picks={picks(3)} labelOf={labelOf} onRemove={() => {}} />)
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['t2', 't1', 't0'])
    expect(list.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 0 }))
    list.scrollTo.mockClear()
    // Dropping a pick doesn't move the row.
    rerender(<ActivePicks picks={picks(2)} labelOf={labelOf} onRemove={() => {}} />)
    expect(list.scrollTo).not.toHaveBeenCalled()
  })
})
