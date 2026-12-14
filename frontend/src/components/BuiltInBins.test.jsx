import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import BuiltInBins from './BuiltInBins'

const albums = n => Array.from({ length: n }, (_, i) => ({ service_id: `a${i}`, name: `A${i}`, image_url: `http://img/${i}.jpg` }))
const BINS = [
  { id: 'builtin:genre:jazz', name: 'Jazz', builtin: true, album_count: 5, albums: albums(5) },
  { id: 'builtin:genre:rock', name: 'Rock', builtin: true, album_count: 3, albums: albums(3) },
]

describe('BuiltInBins', () => {
  it('shows one card per bin, in order, with just the name', () => {
    render(<BuiltInBins bins={BINS} onOpen={() => {}} emptyMessage="none" />)
    const cards = screen.getAllByTestId('collection-card')
    expect(cards.map(c => c.textContent)).toEqual(['Jazz', 'Rock'])
  })

  it('opens a bin', async () => {
    const onOpen = vi.fn()
    render(<BuiltInBins bins={BINS} onOpen={onOpen} emptyMessage="none" />)
    await userEvent.click(screen.getByText('Rock'))
    expect(onOpen).toHaveBeenCalledWith(BINS[1])
  })

  it('shows the empty message with no bins', () => {
    render(<BuiltInBins bins={[]} onOpen={() => {}} emptyMessage="Nothing here yet" />)
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
  })

  it('shows a spinner while loading with no bins yet', () => {
    render(<BuiltInBins bins={[]} loading onOpen={() => {}} emptyMessage="Nothing here yet" />)
    expect(screen.getByTestId('inline-loading-spinner')).toBeInTheDocument()
    expect(screen.queryByText('Nothing here yet')).toBeNull()
  })
})
