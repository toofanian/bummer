import { render, screen } from '@testing-library/react'
import CollectionGrid from './CollectionGrid'
import { CARD_CAPTION_CLASS, CARD_TOP_OFFSET_CLASS } from './cardLayout'

const COLLECTIONS = [
  { id: 'c1', name: 'First' },
  { id: 'c2', name: 'Second' },
  { id: 'c3', name: 'Third' },
]

const ALBUMS_BY_COLLECTION = {
  c1: [
    { service_id: 'a1', name: 'A1', image_url: 'http://img/1.jpg' },
  ],
  c2: [
    { service_id: 'a2', name: 'A2', image_url: 'http://img/2.jpg' },
    { service_id: 'a3', name: 'A3', image_url: 'http://img/3.jpg' },
  ],
  c3: [],
}

describe('CollectionGrid', () => {
  it('renders one card per collection', () => {
    render(<CollectionGrid collections={COLLECTIONS} albumsByCollection={ALBUMS_BY_COLLECTION} onOpen={() => {}} />)
    const cards = screen.getAllByTestId('collection-card')
    expect(cards).toHaveLength(3)
  })

  it('shows empty state when collections empty', () => {
    render(<CollectionGrid collections={[]} albumsByCollection={{}} onOpen={() => {}} />)
    expect(screen.getByText('No collections yet')).toBeInTheDocument()
  })

  it('passes correct albums to each card from albumsByCollection', () => {
    render(<CollectionGrid collections={COLLECTIONS} albumsByCollection={ALBUMS_BY_COLLECTION} onOpen={() => {}} />)
    // c1 has 1 album, c2 has 2, c3 has 0 -> total 3 imgs across mosaics
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(3)
    expect(images.map(i => i.getAttribute('src'))).toEqual([
      'http://img/1.jpg',
      'http://img/2.jpg',
      'http://img/3.jpg',
    ])
  })

  it('passes empty array when collection missing from albumsByCollection', () => {
    render(<CollectionGrid collections={[{ id: 'cx', name: 'X' }]} albumsByCollection={{}} onOpen={() => {}} />)
    const cards = screen.getAllByTestId('collection-card')
    expect(cards).toHaveLength(1)
    expect(screen.queryAllByRole('img')).toHaveLength(0)
  })

  it('uses two wide columns at phone widths and keeps desktop density', () => {
    const { container } = render(<CollectionGrid collections={COLLECTIONS} albumsByCollection={ALBUMS_BY_COLLECTION} onOpen={() => {}} />)
    const grid = container.firstChild
    const classes = grid.className.split(/\s+/)
    expect(classes).toContain('grid-cols-2')
    expect(classes).not.toContain('grid-cols-3')
    // --breakpoint-sm is 390px in this app, so any sm: column step would hit
    // most iPhones (390–430px). Phones stay at 2 columns until md (768px).
    expect(classes.filter(c => c.startsWith('sm:grid-cols-'))).toEqual([])
    expect(classes).toContain('md:grid-cols-5')
    expect(classes).toContain('xl:grid-cols-8')
  })

  it('gives every card the same fixed caption and top offset, whatever the name length', () => {
    const folders = [
      { id: 'f1', name: 'Short', itemCount: 3, covers: [] },
      { id: 'f2', name: 'Projects & experiments for the record club listening nights', itemCount: 2, covers: [] },
    ]
    const collections = [
      { id: 'c1', name: 'Car' },
      { id: 'c2', name: 'A collection with an extremely long name that wraps onto two lines' },
    ]
    const { container } = render(
      <CollectionGrid folders={folders} collections={collections} albumsByCollection={{}} onOpen={() => {}} onOpenFolder={() => {}} />
    )
    const tiles = [...container.firstChild.children]
    expect(tiles).toHaveLength(4)
    for (const tile of tiles) {
      // Same top offset on folder and collection tiles (room for the folder's stacked edge)
      expect(tile.className.split(/\s+/)).toEqual(expect.arrayContaining(CARD_TOP_OFFSET_CLASS.split(' ')))
      // One fixed-height caption per tile, so name length and the item-count line can't change the height
      const captions = tile.querySelectorAll('[data-testid="card-caption"]')
      expect(captions).toHaveLength(1)
      expect(captions[0].className.split(/\s+/)).toEqual(expect.arrayContaining(CARD_CAPTION_CLASS.split(' ')))
    }
    expect(CARD_CAPTION_CLASS).toMatch(/\bh-\[/)
  })
})
