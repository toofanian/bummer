import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import AlbumContextMenu from './AlbumContextMenu'

const album = { service_id: 'a1', name: 'Blue', artists: ['Joni Mitchell'], label: 'Reprise', image_url: 'https://i.scdn.co/image/x' }
const rect = { left: 10, top: 100, width: 120, height: 120, right: 130, bottom: 220 }

function setup(props = {}) {
  const handlers = {
    onPlay: vi.fn(), onRotation: vi.fn(), onTags: vi.fn(), onArtist: vi.fn(), onLabel: vi.fn(), onClose: vi.fn(),
  }
  render(<AlbumContextMenu album={album} rect={rect} {...handlers} {...props} />)
  return handlers
}

const items = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map(b => b.textContent)

describe('AlbumContextMenu', () => {
  it('lists Play, Set rotation, Tags, Go to artist, Go to label', () => {
    setup()
    expect(items()).toEqual(['Play', 'Set rotation', 'Tags', 'Go to artist', 'Go to label'])
    expect(screen.getByRole('menu')).toHaveAccessibleName('Blue')
  })

  it('shows a copy of the cover lifted over the tile', () => {
    setup()
    const cover = screen.getByTestId('context-menu-preview')
    expect(cover.style.left).toBe('10px')
    expect(cover.style.top).toBe('100px')
    expect(cover.style.width).toBe('120px')
  })

  it('runs an action, then closes', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Play' }))
    expect(h.onPlay).toHaveBeenCalledWith(album)
    expect(h.onClose).toHaveBeenCalled()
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

  it('closes on a tap outside and on Escape', () => {
    const h = setup()
    const backdrop = screen.getByTestId('context-menu-backdrop')
    fireEvent.pointerDown(backdrop)
    fireEvent.click(backdrop)
    expect(h.onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(h.onClose).toHaveBeenCalledTimes(2)
  })

  it('stays open when the finger that opened it lifts over the backdrop', () => {
    const h = setup()
    fireEvent.click(screen.getByTestId('context-menu-backdrop'))
    expect(h.onClose).not.toHaveBeenCalled()
  })

  it('opens above the tile when there is no room below', () => {
    window.innerHeight = 800
    setup({ rect: { ...rect, top: 600, bottom: 720 } })
    const menu = screen.getByRole('menu')
    expect(menu.style.bottom).not.toBe('')
    expect(menu.style.top).toBe('')
  })
})
