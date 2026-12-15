import { render, screen } from '@testing-library/react'
import CoverMosaic, { EMPTY_CELL_BG } from './CoverMosaic'

// Class the cards (CollectionCard, FolderCard) put on their body.
const CARD_BODY_BG = 'bg-bg-elevated'

const cover = (n, src = true) => ({
  key: `a${n}`,
  src: src ? `http://img/${n}.jpg` : null,
  alt: `Album ${n}`,
})
const covers = n => Array.from({ length: n }, (_, i) => cover(i + 1))
const cells = container => container.querySelectorAll('[data-testid="cover-mosaic-cell"]')

describe('CoverMosaic', () => {
  it('is always a 2x2 grid', () => {
    for (const n of [0, 1, 2, 3, 4, 6]) {
      const { container, unmount } = render(<CoverMosaic covers={covers(n)} />)
      const mosaic = screen.getByTestId('cover-mosaic')
      expect(mosaic.className).toContain('grid-cols-2')
      expect(mosaic.className).toContain('grid-rows-2')
      expect(cells(container)).toHaveLength(4)
      unmount()
    }
  })

  it('renders covers in order from the first four', () => {
    render(<CoverMosaic covers={covers(6)} />)
    const imgs = screen.getAllByRole('img')
    expect(imgs).toHaveLength(4)
    expect(imgs.map(i => i.getAttribute('src'))).toEqual([
      'http://img/1.jpg', 'http://img/2.jpg', 'http://img/3.jpg', 'http://img/4.jpg',
    ])
  })

  it('fills cells beyond the cover count with the empty-cell color', () => {
    const { container } = render(<CoverMosaic covers={covers(2)} />)
    const c = cells(container)
    expect(c[0].tagName).toBe('IMG')
    expect(c[1].tagName).toBe('IMG')
    for (const empty of [c[2], c[3]]) {
      expect(empty.tagName).toBe('DIV')
      expect(empty.className).toContain(EMPTY_CELL_BG)
      expect(empty).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('uses the empty-cell color for a cover with no image', () => {
    const { container } = render(<CoverMosaic covers={[cover(1), cover(2, false)]} />)
    expect(cells(container)[1].tagName).toBe('DIV')
    expect(cells(container)[1].className).toContain(EMPTY_CELL_BG)
  })

  it('empty-cell color differs from the card body and the old surface-2', () => {
    expect(EMPTY_CELL_BG).not.toBe(CARD_BODY_BG)
    expect(EMPTY_CELL_BG).not.toBe('bg-surface-2')
    expect(EMPTY_CELL_BG).not.toBe('bg-bg')
  })

  it('images load lazily and decode async', () => {
    render(<CoverMosaic covers={covers(4)} />)
    for (const img of screen.getAllByRole('img')) {
      expect(img).toHaveAttribute('loading', 'lazy')
      expect(img).toHaveAttribute('decoding', 'async')
    }
  })
})
