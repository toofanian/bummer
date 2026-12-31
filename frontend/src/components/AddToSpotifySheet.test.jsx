import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AddToSpotifySheet from './AddToSpotifySheet'

describe('AddToSpotifySheet (#397)', () => {
  it('asks about the saved albums, adds them, then closes', async () => {
    let finish
    const onAdd = vi.fn(() => new Promise(r => { finish = r }))
    const onClose = vi.fn()
    render(<AddToSpotifySheet count={3} onAdd={onAdd} onClose={onClose} />)
    expect(screen.getByText('Add your 3 saved albums to your Spotify library too?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onAdd).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled()
    finish({ added: 3, kept: 0 })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('Not now closes without adding', async () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()
    render(<AddToSpotifySheet count={1} onAdd={onAdd} onClose={onClose} />)
    expect(screen.getByText('Add your 1 saved album to your Spotify library too?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onAdd).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })
})
