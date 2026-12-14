import { render, screen, waitFor, within } from '@testing-library/react'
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

  it('shows Added and Played together in one pill, Added active by default', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    expect(screen.queryByAltText('Played Today')).not.toBeInTheDocument()
    const pill = screen.getByRole('button', { name: /showing recently added, tap to show recently played/i })
    const added = within(pill).getByText('Added')
    const played = within(pill).getByText('Played')
    expect(added).toHaveAttribute('data-active', 'true')
    expect(played).toHaveAttribute('data-active', 'false')
    expect(document.querySelectorAll('.overflow-x-auto')).toHaveLength(1)
  })

  it('flips on a tap anywhere, including the active label', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    // Tap the active "Added" half: still switches to Played.
    await userEvent.click(screen.getByText('Added'))
    const pill = screen.getByRole('button', { name: /showing recently played, tap to show recently added/i })
    expect(within(pill).getByText('Played')).toHaveAttribute('data-active', 'true')
    expect(within(pill).getByText('Added')).toHaveAttribute('data-active', 'false')
    expect(screen.getByAltText('Played Today')).toBeInTheDocument()
    expect(screen.queryByAltText('New Album')).not.toBeInTheDocument()

    // Tap the active "Played" half: back to Added.
    await userEvent.click(screen.getByText('Played'))
    expect(screen.getByText('Added')).toHaveAttribute('data-active', 'true')
    expect(screen.getByAltText('New Album')).toBeInTheDocument()

    // Tap the inactive "Played" half: also switches.
    await userEvent.click(screen.getByText('Played'))
    expect(screen.getByText('Played')).toHaveAttribute('data-active', 'true')
  })

  it('styles the switch like the app tab labels: mono caps, dim idle, underlined active', async () => {
    renderBar()
    await waitFor(() => expect(screen.getByAltText('New Album')).toBeInTheDocument())
    const pill = screen.getByRole('button', { name: /showing recently added/i }).className.split(/\s+/)
    expect(pill).toContain('min-h-11')
    expect(pill).toContain('bg-transparent')
    expect(pill).toContain('border-none')
    expect(pill).toContain('font-mono')
    expect(pill).toContain('uppercase')
    const added = screen.getByText('Added')
    const played = screen.getByText('Played')
    expect(added.className.split(/\s+/)).toContain('text-text')
    expect(played.className.split(/\s+/)).toContain('text-text-dim')
    expect(added).toHaveClass('border-accent')
    expect(played).toHaveClass('border-transparent')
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
    await userEvent.click(screen.getByRole('button', { name: /showing recently added/i }))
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
