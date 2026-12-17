import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import AlbumContextMenu from './AlbumContextMenu'

const album = { service_id: 'a1', name: 'Blue', artists: ['Joni Mitchell'], label: 'Reprise', image_url: 'https://i.scdn.co/image/x' }

function setup(props = {}) {
  const handlers = {
    onPlay: vi.fn(), onRotation: vi.fn(), onTags: vi.fn(), onArtist: vi.fn(), onLabel: vi.fn(), onClose: vi.fn(),
  }
  render(<AlbumContextMenu album={album} {...handlers} {...props} />)
  return handlers
}

const items = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map(b => b.getAttribute('aria-label'))

describe('AlbumContextMenu', () => {
  it('lists Play, Set rotation, Tags, Go to artist, Go to label', () => {
    setup()
    expect(items()).toEqual(['Play', 'Set rotation', 'Tags', 'Go to artist', 'Go to label'])
    expect(screen.getByRole('menu')).toHaveAccessibleName('Blue')
  })

  it('is a card centred on the screen: the cover, then the title and artist, then the actions', () => {
    setup()
    const card = screen.getByTestId('context-menu-card')
    expect(card.parentElement.className).toMatch(/items-center/)
    expect(card.parentElement.className).toMatch(/justify-center/)
    const cover = within(card).getByTestId('context-menu-preview')
    const title = within(card).getByText('Blue')
    const menu = within(card).getByRole('menu')
    expect(cover.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(title.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(card).getByText('Joni Mitchell')).toBeInTheDocument()
  })

  it('floats the cover and words with no box, and the actions are a row of symbols', () => {
    setup()
    const card = screen.getByTestId('context-menu-card')
    expect(card.className).not.toMatch(/bg-surface|border/)
    expect(screen.getByRole('menu').className).toMatch(/flex-row|(^| )flex( |$)/)
    for (const b of screen.getAllByRole('menuitem')) {
      expect(b.textContent).toBe('')
      expect(b.querySelector('svg')).not.toBeNull()
    }
  })

  it('runs an action, then fades out and closes', async () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Play' }))
    expect(h.onPlay).toHaveBeenCalledWith(album)
    // It fades out first, then reports closed.
    expect(h.onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('context-menu-card').className).toMatch(/opacity-0/)
    await waitFor(() => expect(h.onClose).toHaveBeenCalled())
  })

  it('passes the artist name and the label', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }))
    expect(h.onArtist).toHaveBeenCalledWith('Joni Mitchell', album)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to label' }))
    expect(h.onLabel).toHaveBeenCalledWith('Reprise', album)
  })

  it('names each artist when there are several', () => {
    setup({ album: { ...album, artists: ['Crosby', 'Nash'] } })
    expect(items()).toEqual(['Play', 'Set rotation', 'Tags', 'Go to Crosby', 'Go to Nash', 'Go to label'])
  })

  it('leaves out what it cannot do: no label, no rotation', () => {
    setup({ album: { ...album, label: null }, onRotation: undefined })
    expect(items()).toEqual(['Play', 'Tags', 'Go to artist'])
  })

  it('says Pause for the album that is playing', () => {
    setup({ playing: true })
    expect(items()[0]).toBe('Pause')
  })

  it('closes on a tap outside, fading out', async () => {
    const h = setup()
    const backdrop = screen.getByTestId('context-menu-backdrop')
    fireEvent.pointerDown(backdrop)
    fireEvent.click(backdrop)
    expect(backdrop.className).toMatch(/opacity-0/)
    // Taps go through to the page while it fades out.
    expect(backdrop.parentElement.className).toMatch(/pointer-events-none/)
    await waitFor(() => expect(h.onClose).toHaveBeenCalledTimes(1))
  })

  it('closes on Escape', async () => {
    const h = setup()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(h.onClose).toHaveBeenCalledTimes(1))
  })

  it('ignores the click of the finger that opened it, landing on an action', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }), { detail: 1 })
    expect(h.onArtist).not.toHaveBeenCalled()
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Go to artist' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }), { detail: 1 })
    expect(h.onArtist).toHaveBeenCalled()
  })

  it('stays open when the finger that opened it lifts over the backdrop', () => {
    const h = setup()
    fireEvent.click(screen.getByTestId('context-menu-backdrop'))
    expect(h.onClose).not.toHaveBeenCalled()
  })
})
