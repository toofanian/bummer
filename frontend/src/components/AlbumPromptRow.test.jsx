import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumPromptRow from './AlbumPromptRow'

const ALBUMS = [
  { service_id: 'a1', name: 'Album One', image_url: 'https://example.com/1.jpg' },
  { service_id: 'a2', name: 'Album Two', image_url: 'https://example.com/2.jpg' },
  { service_id: 'a3', name: 'Album Three', image_url: null },
]

const COLLECTION_MAP = {
  a1: ['col1', 'col2'],
}

describe('AlbumPromptRow', () => {
  it('renders album thumbnails', () => {
    render(
      <AlbumPromptRow
        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(2)
    expect(images[0]).toHaveAttribute('src', 'https://example.com/1.jpg')
  })

  it('shows collection count overlay for albums in collections', () => {
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={COLLECTION_MAP}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('does not show overlay for albums not in any collection', () => {
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={COLLECTION_MAP}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const overlays = screen.queryAllByTestId('collection-count-overlay')
    expect(overlays).toHaveLength(1)
  })

  it('renders placeholder for albums without image_url', () => {
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const placeholders = screen.getAllByTestId('album-placeholder')
    expect(placeholders).toHaveLength(1)
  })

  it('renders nothing when albums array is empty', () => {
    const { container } = render(
      <AlbumPromptRow
        albums={[]}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('shows checkmark overlay when album is selected', () => {
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set(['a1'])}
        onToggleSelect={() => {}}
      />
    )
    const overlay = screen.getByTestId('selected-overlay')
    expect(overlay).toBeInTheDocument()
  })

  it('calls onToggleSelect with album service_id on click', async () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={onToggleSelect}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /select album one/i }))
    expect(onToggleSelect).toHaveBeenCalledWith('a1')
  })

  it('shows both checkmark and collection count when selected and in collections', () => {
    render(
      <AlbumPromptRow

        albums={ALBUMS}
        albumCollectionMap={COLLECTION_MAP}
        selectedIds={new Set(['a1'])}
        onToggleSelect={() => {}}
      />
    )
    expect(screen.getByTestId('selected-overlay')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('renders all albums without truncating to visible count', () => {
    const manyAlbums = Array.from({ length: 20 }, (_, i) => ({
      service_id: `alb-${i}`,
      name: `Album ${i}`,
      image_url: `https://example.com/${i}.jpg`,
    }))
    render(
      <AlbumPromptRow
        albums={manyAlbums}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(20)
  })

  it('has horizontal scroll styling on the container', () => {
    render(
      <AlbumPromptRow
        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const scrollContainer = document.querySelector('.prompt-row-scroll')
    expect(scrollContainer.className).toContain('overflow-x-auto')
    expect(scrollContainer.style.scrollBehavior).toBe('smooth')
  })

  it('horizontal strip contains its overscroll and never scrolls vertically', () => {
    const { container } = render(
      <AlbumPromptRow
        albums={ALBUMS}
        albumCollectionMap={{}}
        selectedIds={new Set()}
        onToggleSelect={() => {}}
      />
    )
    const strip = container.querySelector('.overflow-x-auto')
    // iOS: hitting the end of the strip must not rubber-band the page/parent
    expect(strip.className).toContain('overscroll-x-contain')
    expect(strip.className).toContain('overflow-y-hidden')
  })
})

describe('AlbumPromptRow — album details', () => {
  it('the tile is a hover group, so its ⓘ only shows on desktop hover', () => {
    render(
      <AlbumPromptRow albums={ALBUMS} albumCollectionMap={{}} selectedIds={new Set()} onToggleSelect={() => {}} onShowDetails={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Album details: Album Two' }).parentElement).toHaveClass('group')
  })

  it('corner ⓘ opens details without toggling selection', async () => {
    const onToggleSelect = vi.fn()
    const onShowDetails = vi.fn()
    render(
      <AlbumPromptRow albums={ALBUMS} albumCollectionMap={{}} selectedIds={new Set()} onToggleSelect={onToggleSelect} onShowDetails={onShowDetails} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Album Two' }))
    expect(onShowDetails).toHaveBeenCalledWith('a2', expect.objectContaining({ name: 'Album Two' }))
    expect(onToggleSelect).not.toHaveBeenCalled()
  })

  it('right-click on a tile opens details', () => {
    const onShowDetails = vi.fn()
    render(
      <AlbumPromptRow albums={ALBUMS} albumCollectionMap={{}} selectedIds={new Set()} onToggleSelect={() => {}} onShowDetails={onShowDetails} />
    )
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    screen.getByRole('button', { name: 'Select Album One' }).dispatchEvent(evt)
    expect(onShowDetails).toHaveBeenCalledWith('a1', expect.objectContaining({ name: 'Album One' }))
  })

  it('tapping a tile still toggles selection', async () => {
    const onToggleSelect = vi.fn()
    render(
      <AlbumPromptRow albums={ALBUMS} albumCollectionMap={{}} selectedIds={new Set()} onToggleSelect={onToggleSelect} onShowDetails={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Select Album One' }))
    expect(onToggleSelect).toHaveBeenCalledWith('a1')
  })
})
