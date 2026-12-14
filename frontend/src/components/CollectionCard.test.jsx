import { render, screen, fireEvent } from '@testing-library/react'
import CollectionCard from './CollectionCard'
import { EMPTY_CELL_BG } from './CoverMosaic'

const ALBUMS = [
  { service_id: 'a1', name: 'Album One', image_url: 'http://img/1.jpg' },
  { service_id: 'a2', name: 'Album Two', image_url: 'http://img/2.jpg' },
  { service_id: 'a3', name: 'Album Three', image_url: 'http://img/3.jpg' },
  { service_id: 'a4', name: 'Album Four', image_url: 'http://img/4.jpg' },
  { service_id: 'a5', name: 'Album Five', image_url: 'http://img/5.jpg' },
]

const COLLECTION = { id: 'c1', name: 'My Collection', cover_album_id: null }

describe('CollectionCard', () => {
  it('renders 2x2 mosaic from first 4 albums', () => {
    render(<CollectionCard collection={COLLECTION} albums={ALBUMS} onOpen={() => {}} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(4)
    expect(images[0]).toHaveAttribute('src', 'http://img/1.jpg')
    expect(images[3]).toHaveAttribute('src', 'http://img/4.jpg')
  })

  it('renders single full-bleed cover when cover_album_id matches an album', () => {
    const collection = { ...COLLECTION, cover_album_id: 'a3' }
    render(<CollectionCard collection={collection} albums={ALBUMS} onOpen={() => {}} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(1)
    expect(images[0]).toHaveAttribute('src', 'http://img/3.jpg')
  })

  it('falls back to mosaic if cover_album_id does not match any album', () => {
    const collection = { ...COLLECTION, cover_album_id: 'missing' }
    render(<CollectionCard collection={collection} albums={ALBUMS} onOpen={() => {}} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(4)
  })

  it('renders gray placeholder when albums empty', () => {
    const { container } = render(<CollectionCard collection={COLLECTION} albums={[]} onOpen={() => {}} />)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    const placeholder = container.querySelector('[data-testid="collection-card-placeholder"]')
    expect(placeholder).toBeTruthy()
  })

  it('keeps a 2x2 mosaic with filled empty cells for fewer than 4 albums', () => {
    const { container } = render(<CollectionCard collection={COLLECTION} albums={ALBUMS.slice(0, 3)} onOpen={() => {}} />)
    expect(screen.getAllByRole('img')).toHaveLength(3)
    const cells = container.querySelectorAll('[data-testid="cover-mosaic-cell"]')
    expect(cells).toHaveLength(4)
    expect(cells[3].className).toContain(EMPTY_CELL_BG)
    const body = screen.getByTestId('collection-card')
    expect(body.className).not.toContain(EMPTY_CELL_BG)
  })

  it('click calls onOpen with collection object', () => {
    const onOpen = vi.fn()
    render(<CollectionCard collection={COLLECTION} albums={ALBUMS} onOpen={onOpen} />)
    fireEvent.click(screen.getByTestId('collection-card'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith(COLLECTION)
  })

  it('renders collection name as text', () => {
    render(<CollectionCard collection={COLLECTION} albums={ALBUMS} onOpen={() => {}} />)
    expect(screen.getByText('My Collection')).toBeInTheDocument()
  })

  it('lets long names wrap to two lines instead of truncating to one', () => {
    const long = { id: 'c-long', name: 'A very long collection name that will not fit on one line' }
    render(<CollectionCard collection={long} albums={[]} onOpen={() => {}} />)
    const name = screen.getByText(long.name)
    expect(name.className).toContain('line-clamp-2')
    expect(name.className).not.toContain('truncate')
    expect(name).toHaveAttribute('title', long.name)
  })

  it('cover images load lazily and decode off the main thread', () => {
    render(<CollectionCard collection={{ id: 'c', name: 'C' }} albums={ALBUMS} onOpen={() => {}} />)
    for (const img of screen.getAllByRole('img')) {
      expect(img).toHaveAttribute('loading', 'lazy')
      expect(img).toHaveAttribute('decoding', 'async')
    }
  })
})
