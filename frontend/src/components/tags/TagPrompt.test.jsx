import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

vi.mock('../../api', () => ({ apiFetch: vi.fn() }))
import { apiFetch } from '../../api'
import TagPrompt from './TagPrompt'

const added = [
  { service_id: 'a1', name: 'Brightwater', image_url: 'https://x/1.jpg' },
  { service_id: 'a2', name: 'Homegrown', image_url: null },
]
const played = [{ service_id: 'a3', name: 'Night Bus', image_url: 'https://x/3.jpg' }]

function respond(data) {
  apiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => data })
}

describe('TagPrompt', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    localStorage.clear()
  })

  it('shows recently added albums in a row, and Played flips it to recently played', async () => {
    respond({ recently_added: added, recently_played: played })
    render(<TagPrompt session={null} albumCollectionMap={{}} onEditTags={vi.fn()} />)
    const row = await screen.findByRole('list', { name: 'Albums to tag' })
    expect(within(row).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Tag Brightwater', 'Tag Homegrown'])
    const toggle = screen.getByRole('button', { name: 'Showing recently added, tap for recently played' })
    fireEvent.click(toggle)
    expect(within(row).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Tag Night Bus'])
    expect(toggle).toHaveAccessibleName('Showing recently played, tap for recently added')
    fireEvent.click(toggle)
    expect(within(row).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Tag Brightwater', 'Tag Homegrown'])
  })

  it('the toggle skips the app-wide press dim, and its words fade between bright and dim', async () => {
    respond({ recently_added: added, recently_played: played })
    render(<TagPrompt session={null} albumCollectionMap={{}} onEditTags={vi.fn()} />)
    const toggle = await screen.findByRole('button', { name: /^Showing recently/ })
    // A class with "active:" opts out of the shared press dim (tailwind.css).
    expect(toggle.className).toContain('active:opacity-100')
    for (const word of toggle.children) expect(word.className).toContain('transition-colors')
  })

  it('marks albums that already have tags with their count', async () => {
    respond({ recently_added: added, recently_played: [] })
    render(<TagPrompt session={null} albumCollectionMap={{ a1: ['t1', 't2'] }} onEditTags={vi.fn()} />)
    const tagged = await screen.findByRole('button', { name: 'Tag Brightwater' })
    expect(within(tagged).getByText('2')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Tag Homegrown' })).queryByText(/\d/)).toBeNull()
  })

  it('a tap opens the tag picker for that album', async () => {
    respond({ recently_added: added, recently_played: [] })
    const onEditTags = vi.fn()
    render(<TagPrompt session={null} albumCollectionMap={{}} onEditTags={onEditTags} />)
    const tile = await screen.findByRole('button', { name: 'Tag Brightwater' })
    fireEvent.click(tile)
    expect(onEditTags).toHaveBeenCalledWith(added[0], tile)
  })

  it('shows nothing when there is no history', async () => {
    respond({ recently_added: [], recently_played: [] })
    const { container } = render(<TagPrompt session={null} albumCollectionMap={{}} onEditTags={vi.fn()} />)
    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
