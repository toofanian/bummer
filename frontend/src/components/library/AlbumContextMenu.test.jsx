import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import AlbumContextMenu from './AlbumContextMenu'

const album = { service_id: 'a1', name: 'Blue', artists: ['Joni Mitchell'], label: 'Reprise', image_url: 'https://i.scdn.co/image/x' }

function setup(props = {}) {
  const handlers = {
    onPlay: vi.fn(), onRotation: vi.fn(), onTags: vi.fn(), onArtist: vi.fn(), onLabel: vi.fn(), onCopyLink: vi.fn(), onClose: vi.fn(),
  }
  render(<AlbumContextMenu album={album} {...handlers} {...props} />)
  return handlers
}

const items = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map(b => b.getAttribute('aria-label'))

describe('AlbumContextMenu', () => {
  it('copies the album link, fills the chain with amber, then closes (#393)', async () => {
    const onCopyLink = vi.fn().mockResolvedValue(true)
    const h = setup({ onCopyLink })
    const item = screen.getByRole('menuitem', { name: 'Copy link' })
    fireEvent.click(item)
    expect(onCopyLink).toHaveBeenCalledWith(album)
    // It stays open while the chain fills, then closes on its own.
    expect(await within(item).findByTestId('link-trace')).toBeInTheDocument()
    expect(h.onClose).not.toHaveBeenCalled()
    await waitFor(() => expect(h.onClose).toHaveBeenCalled(), { timeout: 3000 })
  })

  it('closes straight away when the copy failed (#393)', async () => {
    const h = setup({ onCopyLink: vi.fn().mockResolvedValue(false) })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy link' }))
    await waitFor(() => expect(screen.getByRole('menu').className).toMatch(/opacity-0/))
    expect(screen.queryByTestId('link-trace')).toBeNull()
    await waitFor(() => expect(h.onClose).toHaveBeenCalled())
  })

  it('leaves Copy link out without a handler (#393)', () => {
    setup({ onCopyLink: undefined })
    expect(items()).not.toContain('Copy link')
  })

  it('lists Play, Set rotation, Tags, Go to artist, Go to label, Copy link', () => {
    setup()
    expect(items()).toEqual(['Play', 'Set rotation', 'Tags', 'Go to artist', 'Go to label', 'Copy link'])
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
    expect(screen.getByRole('menu').className).toMatch(/opacity-0/)
    await waitFor(() => expect(h.onClose).toHaveBeenCalled())
  })

  it('grows the cover out of the pressed tile, hides the tile meanwhile, and shrinks back into it', async () => {
    const tile = document.createElement('div')
    document.body.appendChild(tile)
    const real = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      return this === tile
        ? { left: 10, top: 20, width: 100, height: 100, right: 110, bottom: 120, x: 10, y: 20 }
        : { left: 50, top: 200, width: 300, height: 300, right: 350, bottom: 500, x: 50, y: 200 }
    }
    try {
      const h = setup({ origin: tile })
      const cover = screen.getByTestId('context-menu-preview')
      // Drawn first where the tile is: moved and scaled down to its size.
      expect(cover.style.transform).toBe('translate(-40px, -180px) scale(0.3333, 0.3333)')
      expect(tile.style.visibility).toBe('hidden')
      await waitFor(() => expect(cover.style.transform).toBe('none'))
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(cover.style.transform).toBe('translate(-40px, -180px) scale(0.3333, 0.3333)')
      await waitFor(() => expect(h.onClose).toHaveBeenCalled())
      expect(tile.style.visibility).toBe('')
    } finally {
      Element.prototype.getBoundingClientRect = real
      tile.remove()
    }
  })

  it('passes the artist name and the label', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }))
    expect(h.onArtist).toHaveBeenCalledWith('Joni Mitchell', album)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to label' }))
    expect(h.onLabel).toHaveBeenCalledWith('Reprise', album)
  })

  it('keeps one artist symbol when there are several; tapping it offers each by name', () => {
    const h = setup({ album: { ...album, artists: ['Crosby', 'Nash'] } })
    expect(items()).toEqual(['Play', 'Set rotation', 'Tags', 'Go to artist', 'Go to label', 'Copy link'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }))
    expect(h.onArtist).not.toHaveBeenCalled()
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map(b => b.textContent)).toEqual(['Crosby', 'Nash'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Nash' }))
    expect(h.onArtist).toHaveBeenCalledWith('Nash', expect.objectContaining({ name: 'Blue' }))
  })

  it('never wraps its row of symbols', () => {
    setup({ album: { ...album, artists: ['Crosby', 'Stills', 'Nash', 'Young'] } })
    expect(screen.getByRole('menu').className).toMatch(/flex-nowrap/)
  })

  it('leaves out what it cannot do: no label, no rotation', () => {
    setup({ album: { ...album, label: null }, onRotation: undefined })
    expect(items()).toEqual(['Play', 'Tags', 'Go to artist', 'Copy link'])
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

  describe('keyboard focus', () => {
    it('moves focus to Play when it opens', async () => {
      setup()
      await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Play' })).toHaveFocus())
    })

    it('keeps Tab inside the menu, wrapping both ways', async () => {
      setup()
      const play = screen.getByRole('menuitem', { name: 'Play' })
      const last = screen.getByRole('menuitem', { name: 'Copy link' })
      await waitFor(() => expect(play).toHaveFocus())
      fireEvent.keyDown(play, { key: 'Tab', shiftKey: true })
      expect(last).toHaveFocus()
      fireEvent.keyDown(last, { key: 'Tab' })
      expect(play).toHaveFocus()
      fireEvent.keyDown(play, { key: 'Tab' })
      expect(screen.getByRole('menuitem', { name: 'Set rotation' })).toHaveFocus()
    })

    it('arrow keys move along the row', async () => {
      setup()
      const play = screen.getByRole('menuitem', { name: 'Play' })
      await waitFor(() => expect(play).toHaveFocus())
      fireEvent.keyDown(play, { key: 'ArrowRight' })
      expect(screen.getByRole('menuitem', { name: 'Set rotation' })).toHaveFocus()
      fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' })
      fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' })
      expect(screen.getByRole('menuitem', { name: 'Copy link' })).toHaveFocus()
    })

    it('gives focus back to the tile when it closes', async () => {
      const tile = document.createElement('div')
      tile.tabIndex = 0
      document.body.appendChild(tile)
      const h = setup({ returnFocus: tile })
      await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Play' })).toHaveFocus())
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(h.onClose).toHaveBeenCalled())
      expect(tile).toHaveFocus()
      tile.remove()
    })

    it('shows no focus ring when opened by touch or a right click', async () => {
      setup()
      const play = screen.getByRole('menuitem', { name: 'Play' })
      await waitFor(() => expect(play).toHaveFocus())
      expect(play.className).not.toMatch(/ring-2/)
    })

    it('shows the focus ring once a key moves focus', async () => {
      setup()
      const play = screen.getByRole('menuitem', { name: 'Play' })
      await waitFor(() => expect(play).toHaveFocus())
      fireEvent.keyDown(play, { key: 'ArrowRight' })
      expect(screen.getByRole('menuitem', { name: 'Set rotation' }).className).toMatch(/focus-visible:ring-2/)
    })

    it('shows the focus ring when opened from a keyboard-focused tile', async () => {
      const tile = document.createElement('div')
      tile.matches = sel => sel === ':focus-visible'
      setup({ returnFocus: tile })
      const play = screen.getByRole('menuitem', { name: 'Play' })
      await waitFor(() => expect(play).toHaveFocus())
      expect(play.className).toMatch(/focus-visible:ring-2/)
    })

    it('focuses the first name when the artist symbol swaps the row', async () => {
      setup({ album: { ...album, artists: ['Joni Mitchell', 'David Crosby'] } })
      await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Play' })).toHaveFocus())
      fireEvent.click(screen.getByRole('menuitem', { name: 'Go to artist' }))
      await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Joni Mitchell' })).toHaveFocus())
    })
  })

  it('removes from the library after naming it, so a stray tap does nothing (#397)', () => {
    const onRemove = vi.fn()
    setup({ onRemove })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from library' }))
    expect(onRemove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from library' }))
    expect(onRemove).toHaveBeenCalledWith(album)
  })

  it('leaves Remove out without a handler (#397)', () => {
    setup()
    expect(items()).not.toContain('Remove from library')
  })
})

