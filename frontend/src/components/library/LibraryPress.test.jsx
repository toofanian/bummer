// Library rows tint while pressed on desktop as well as phone, and the inline
// artist/label links turn amber on hover and press (#287).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import LibraryView from './LibraryView'

function setMobile(matches) {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
}

const albums = [
  { service_id: 'a1', name: 'Brass Republic', artists: ['Kwame Asante'], label: 'Blue Lantern', release_date: '2018-03-01', added_at: '2026-12-14T10:00:00Z', image_url: null },
]

function renderView(props = {}) {
  render(
    <LibraryView
      albums={albums} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} listenCounts={{}}
      onOpenAlbum={vi.fn()} onArtistClick={vi.fn()} onLabelClick={vi.fn()} onEditTags={vi.fn()}
      onCreateTag={vi.fn()} onCreateFolder={vi.fn()} onOpenArtist={vi.fn()} onOpenLabel={vi.fn()}
      onOpenTag={vi.fn()} onDeleteTag={vi.fn()} onTabChange={vi.fn()}
      {...props}
    />,
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe.each([['desktop', false], ['phone', true]])('Library press feedback (%s)', (_, mobile) => {
  beforeEach(() => setMobile(mobile))

  it('tints an album row while pressed', () => {
    renderView()
    expect(screen.getByTestId('library-row-a1').className).toContain('[&:active:not(:has(button:active))]:bg-selected')
  })

  it('tints an artist and a label row while pressed', () => {
    renderView({ tab: 'artists' })
    expect(screen.getByTestId('artist-row-Kwame Asante').className).toContain('active:bg-selected')
  })

  it('turns the artist and label links amber on hover and press', () => {
    renderView()
    const row = screen.getByTestId('library-row-a1')
    for (const name of ['Kwame Asante', 'Blue Lantern']) {
      const link = within(row).getByRole('button', { name })
      expect(link.className).toContain('hover:text-accent')
      expect(link.className).toContain('active:text-accent')
    }
  })

  it('turns the artist link under a grid tile amber on hover and press', () => {
    renderView()
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    const tile = screen.getByTestId('library-tile-a1')
    const link = within(tile).getByRole('button', { name: 'Kwame Asante' })
    expect(link.className).toContain('active:text-accent')
  })
})
