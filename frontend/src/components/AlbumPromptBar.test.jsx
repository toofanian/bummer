import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumPromptBar from './AlbumPromptBar'
import { vi } from 'vitest'

vi.mock('../api', () => ({
  apiFetch: vi.fn(),
}))

import { apiFetch } from '../api'

const COLLECTIONS = [
  { id: 'col1', name: 'Chill' },
  { id: 'col2', name: 'Workout' },
]

const HOME_DATA = {
  recently_added: [
    { service_id: 'ra1', name: 'New Album', image_url: 'https://example.com/new.jpg' },
  ],
  recently_played: [
    { service_id: 'rp1', name: 'Played Today', image_url: 'https://example.com/today.jpg' },
    { service_id: 'rp2', name: 'Played This Week', image_url: 'https://example.com/week.jpg' },
  ],
}

function renderBar(overrides = {}) {
  const defaults = {
    albumCollectionMap: {},
    collections: COLLECTIONS,
    session: { access_token: 'test-token' },
    onBulkAdd: vi.fn(),
    onCreate: vi.fn(),
  }
  return render(<AlbumPromptBar {...defaults} {...overrides} />)
}

describe('AlbumPromptBar', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({
      json: () => Promise.resolve(HOME_DATA),
    })
  })

  it('shows a single strip with an Added | Played toggle, Added by default', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    expect(screen.queryByAltText('Played Today')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Played' })).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelectorAll('.overflow-x-auto')).toHaveLength(1)
  })

  it('renders the switcher as one horizontal segmented toggle-group pill', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    const group = screen.getByRole('group', { name: 'Recent albums' })
    expect(group).toHaveAttribute('data-slot', 'toggle-group')
    expect(group).toHaveAttribute('data-orientation', 'horizontal')
    expect(group.className.split(/\s+/)).toContain('rounded-lg')
    expect(group.className.split(/\s+/)).toContain('border')
    for (const name of ['Added', 'Played']) {
      const btn = screen.getByRole('button', { name })
      expect(btn).toHaveAttribute('data-slot', 'toggle-group-item')
      expect(group).toContainElement(btn)
    }
  })

  it('styles the active segment as an inverted pill with app tokens (dark-mode contrast)', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    for (const name of ['Added', 'Played']) {
      const cls = screen.getByRole('button', { name }).className.split(/\s+/)
      expect(cls).toContain('aria-pressed:bg-text')
      expect(cls).toContain('aria-pressed:text-bg')
      expect(cls).toContain('text-text-dim')
      expect(cls).not.toContain('aria-pressed:bg-muted')
      expect(cls).not.toContain('hover:bg-muted')
    }
  })

  it('keeps Added selected when the active segment is clicked again', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Added' }))
    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByAltText('New Album')).toBeInTheDocument()
  })

  it('switches the strip to recently played', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Played' }))
    expect(screen.getByAltText('Played Today')).toBeInTheDocument()
    expect(screen.queryByAltText('New Album')).not.toBeInTheDocument()
  })

  it('uses small covers', async () => {
    renderBar()
    const btn = await waitFor(() => screen.getByRole('button', { name: /select new album/i }))
    expect(btn).toHaveStyle({ width: '44px', height: '44px' })
  })

  it('does not render action button when no albums selected', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /add to collection/i })).not.toBeInTheDocument()
  })

  it('keeps the selection when switching between Added and Played', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: /select new album/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Played' }))
    expect(screen.getByRole('button', { name: /add to collection/i })).toBeInTheDocument()
  })

  it('opens CollectionPicker when action button clicked', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: /select new album/i }))
    await userEvent.click(screen.getByRole('button', { name: /add to collection/i }))
    expect(screen.getByText('Chill')).toBeInTheDocument()
  })

  it('renders nothing when home data has no albums', async () => {
    apiFetch.mockResolvedValue({
      json: () => Promise.resolve({ recently_added: [], recently_played: [] }),
    })
    renderBar()
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 0))
    expect(screen.queryByTestId('album-prompt-bar')).not.toBeInTheDocument()
  })

  it('clears selection and closes picker after successful bulk add', async () => {
    const onBulkAdd = vi.fn().mockResolvedValue(undefined)
    renderBar({ onBulkAdd })
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: /select new album/i }))
    await userEvent.click(screen.getByRole('button', { name: /add to collection/i }))
    await userEvent.click(screen.getByText('Chill'))
    expect(onBulkAdd).toHaveBeenCalledWith('col1', ['ra1'])
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /add to collection/i })).not.toBeInTheDocument()
    })
  })
})
