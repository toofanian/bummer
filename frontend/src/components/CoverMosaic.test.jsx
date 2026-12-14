import { render, screen } from '@testing-library/react'
import CoverMosaic from './CoverMosaic'

const album = (n, image = true) => ({
  service_id: `a${n}`,
  name: `Album ${n}`,
  image_url: image ? `http://img/${n}.jpg` : null,
})
const albums = n => Array.from({ length: n }, (_, i) => album(i + 1))

const tiles = container =>
  container.querySelectorAll('[data-testid="cover-mosaic-tile"]')

describe('CoverMosaic', () => {
  it('renders a single placeholder when there are no albums', () => {
    const { container } = render(<CoverMosaic albums={[]} />)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(tiles(container)).toHaveLength(1)
    expect(screen.getByTestId('cover-mosaic')).toHaveAttribute('data-layout', '0')
  })

  it('renders one full-bleed cover for 1 album', () => {
    const { container } = render(<CoverMosaic albums={albums(1)} />)
    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(tiles(container)).toHaveLength(1)
    expect(screen.getByTestId('cover-mosaic')).toHaveAttribute('data-layout', '1')
  })

  it('renders two side-by-side halves for 2 albums', () => {
    const { container } = render(<CoverMosaic albums={albums(2)} />)
    const mosaic = screen.getByTestId('cover-mosaic')
    expect(mosaic).toHaveAttribute('data-layout', '2')
    expect(mosaic.className).toContain('grid-cols-2')
    expect(mosaic.className).toContain('grid-rows-1')
    expect(tiles(container)).toHaveLength(2)
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })

  it('renders one left half and two stacked right for 3 albums', () => {
    const { container } = render(<CoverMosaic albums={albums(3)} />)
    const mosaic = screen.getByTestId('cover-mosaic')
    expect(mosaic).toHaveAttribute('data-layout', '3')
    expect(mosaic.className).toContain('grid-cols-2')
    expect(mosaic.className).toContain('grid-rows-2')
    const t = tiles(container)
    expect(t).toHaveLength(3)
    expect(t[0].className).toContain('row-span-2')
    expect(t[1].className).not.toContain('row-span-2')
    expect(t[2].className).not.toContain('row-span-2')
    expect(screen.getAllByRole('img').map(i => i.getAttribute('src'))).toEqual([
      'http://img/1.jpg', 'http://img/2.jpg', 'http://img/3.jpg',
    ])
  })

  it('renders a 2x2 grid from the first 4 albums when there are 4 or more', () => {
    const { container } = render(<CoverMosaic albums={albums(6)} />)
    const mosaic = screen.getByTestId('cover-mosaic')
    expect(mosaic).toHaveAttribute('data-layout', '4')
    expect(mosaic.className).toContain('grid-rows-2')
    expect(tiles(container)).toHaveLength(4)
    const imgs = screen.getAllByRole('img')
    expect(imgs).toHaveLength(4)
    expect(imgs[3]).toHaveAttribute('src', 'http://img/4.jpg')
  })

  it('never renders blank cells: every tile holds an album', () => {
    for (const n of [1, 2, 3, 4, 7]) {
      const { container, unmount } = render(<CoverMosaic albums={albums(n)} />)
      expect(tiles(container)).toHaveLength(Math.min(n, 4))
      unmount()
    }
  })

  it('uses a placeholder color distinct from the card body for missing art', () => {
    const { container } = render(<CoverMosaic albums={[album(1), album(2, false)]} />)
    const t = tiles(container)
    expect(t[1].tagName).toBe('DIV')
    expect(t[1]).toHaveAttribute('aria-label', 'Album 2')
    expect(t[1].className).not.toContain('bg-surface-2')
    expect(t[1].className).toContain('bg-hover-border')
  })

  it('empty placeholder also avoids the card body color', () => {
    const { container } = render(<CoverMosaic albums={[]} />)
    expect(tiles(container)[0].className).not.toContain('bg-surface-2')
  })

  it('images load lazily and decode async', () => {
    render(<CoverMosaic albums={albums(4)} />)
    for (const img of screen.getAllByRole('img')) {
      expect(img).toHaveAttribute('loading', 'lazy')
      expect(img).toHaveAttribute('decoding', 'async')
    }
  })
})
