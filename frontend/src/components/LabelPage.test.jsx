import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import LabelPage from './LabelPage'
import { groupByLabel } from '../lib/labels'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: '/1.jpg', release_date: '1997', added_at: '2024-01-01' },
  { service_id: 'a2', name: 'Kid A', artists: ['Radiohead'], label: 'Parlophone Records', image_url: '/2.jpg', release_date: '2000', added_at: '2024-02-01' },
  { service_id: 'a3', name: 'Parachutes', artists: ['Coldplay'], label: 'Parlophone', image_url: '/3.jpg', release_date: '2000-07-10', added_at: '2024-03-01' },
  { service_id: 'b1', name: 'Blue Train', artists: ['John Coltrane'], label: 'Blue Note', image_url: '/4.jpg', release_date: '1958', added_at: '2024-03-01' },
]

function setup(props = {}, { aliases = {}, singletons = false } = {}) {
  const groups = groupByLabel(ALBUMS, aliases, { singletons })
  const group = props.group ?? groups.find(g => g.key === 'parlophone')
  const handlers = {
    onBack: vi.fn(),
    onPlay: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
  }
  render(
    <LabelPage
      group={group}
      listenCounts={{ a1: 4, a3: 1 }}
      albumCollectionMap={{}}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

beforeEach(() => {
  localStorage.clear()
})

function order(names) {
  const text = document.body.textContent
  return [...names].sort((x, y) => text.indexOf(x) - text.indexOf(y))
}

describe('LabelPage — header', () => {
  it('shows name and only the album count', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Parlophone' })).toBeInTheDocument()
    expect(screen.getByTestId('label-meta')).toHaveTextContent(/^3 albums$/)
  })

  it('sets the label name at 22px, not the old 30px (#310)', () => {
    setup()
    const h = screen.getByRole('heading', { name: 'Parlophone' })
    expect(h).toHaveClass('text-[22px]')
    expect(h).not.toHaveClass('text-[30px]')
  })

  it('shows the label logo instead of the cover mosaic when there is one', () => {
    setup({ logo: { url: 'https://l/p.png', dark: false } })
    const logo = screen.getByTestId('label-logo')
    expect(logo.querySelector('img')).toHaveAttribute('src', 'https://l/p.png')
  })

  it('shows a blank tile, not the mosaic, while the logo is not known yet (#425)', () => {
    setup({ logo: undefined, logoPending: true })
    expect(screen.getByTestId('label-logo-pending')).toBeInTheDocument()
    expect(screen.queryByTestId('label-logo')).not.toBeInTheDocument()
  })

  it('keeps the cover mosaic without a logo', () => {
    setup({ logo: null })
    expect(screen.queryByTestId('label-logo')).not.toBeInTheDocument()
  })

  it('has no stats, actions or view switch', () => {
    setup()
    expect(screen.queryByText(/\d+ artists?/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+ plays?/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Top/)).not.toBeInTheDocument()
    expect(screen.queryByText('1997–2000')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /random album/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /make a collection/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /label page view/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'By artist' })).not.toBeInTheDocument()
  })

  it('shows a cover mosaic of the label albums', () => {
    setup()
    const cells = screen.getByTestId('cover-mosaic').querySelectorAll('img')
    expect(cells).toHaveLength(3)
  })

  it('goes back', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(h.onBack).toHaveBeenCalled()
  })
})

describe('LabelPage — albums', () => {
  it('lists the albums in one list, newest release first', () => {
    setup()
    expect(screen.queryAllByTestId('label-section-header')).toHaveLength(0)
    expect(order(['OK Computer', 'Kid A', 'Parachutes'])).toEqual(['Parachutes', 'Kid A', 'OK Computer'])
  })
})

describe('LabelPage — no rename or merge', () => {
  it('has no options menu', () => {
    setup()
    expect(screen.queryByRole('button', { name: /label options/i })).not.toBeInTheDocument()
  })
})

describe('LabelPage — singletons', () => {
  it('lists the singleton albums with no section headers', () => {
    const groups = groupByLabel(ALBUMS, {}, { singletons: true })
    const group = groups.find(g => g.kind === 'singletons')
    setup({ group, allGroups: groups })
    expect(screen.queryAllByTestId('label-section-header')).toHaveLength(0)
    expect(screen.getByText('Blue Train')).toBeInTheDocument()
  })
})

describe('LabelPage — artist links (#279)', () => {
  it('opens an artist page when an artist in the Artists row is tapped', async () => {
    const onArtistClick = vi.fn()
    setup({ onArtistClick })
    const row = screen.getByTestId('group-related')
    expect(row).toHaveTextContent(/^Radiohead, Coldplay$/)
    await userEvent.click(within(row).getByRole('button', { name: 'Coldplay' }))
    expect(onArtistClick).toHaveBeenCalledWith('Coldplay')
  })
})

describe('LabelPage — "+N more" artists (#279)', () => {
  it('shows every artist when "+N more" is tapped', async () => {
    const many = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].map((artist, i) => (
      { service_id: `m${i}`, name: `Record ${i}`, artists: [artist], label: 'Big Label', image_url: '/x.jpg', release_date: '2000', added_at: '2024-01-01' }
    ))
    const group = groupByLabel(many).find(g => g.key === 'big label')
    setup({ group, onArtistClick: vi.fn() })
    const row = screen.getByTestId('group-related')
    expect(within(row).queryByRole('button', { name: 'A7' })).not.toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: '+2 more' }))
    expect(within(row).getByRole('button', { name: 'A7' })).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /more/ })).not.toBeInTheDocument()
  })
})

describe('LabelPage — All albums (#365, #397)', () => {
  it('on phone keeps Your library inside the In your library tab, not under All (#549)', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const mm = window.matchMedia
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    try {
      const label = vi.fn(async () => ({ albums: [] }))
      const groups = groupByLabel(ALBUMS, {})
      render(
        <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
          <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
        </CatalogProvider>,
      )
      const plays = screen.getByTestId('group-plays-total')
      expect(screen.getByTestId('group-albums-library')).toContainElement(plays)
      expect(screen.getByTestId('group-albums-all')).not.toContainElement(plays)
    } finally {
      window.matchMedia = mm
    }
  })

  it('on phone locks the tabs under the pinned header once they reach it, and they still switch (#549)', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const mm = window.matchMedia
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    let tabsTop = 300
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const top = this.dataset?.testid === 'group-tabs' ? tabsTop : 0
      return { top, bottom: top + 44, left: 0, right: 390, width: 390, height: 44, x: 0, y: top }
    })
    try {
      const label = vi.fn(async () => ({ albums: [] }))
      const groups = groupByLabel(ALBUMS, {})
      render(
        <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
          <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
        </CatalogProvider>,
      )
      const pane = screen.getByTestId('group-page-scroll')
      pane.scrollTop = 100
      fireEvent.scroll(pane)
      expect(screen.queryByTestId('group-tabs-pinned')).toBeNull()

      tabsTop = 40
      pane.scrollTop = 360
      fireEvent.scroll(pane)
      const pinned = await screen.findByTestId('group-tabs-pinned')
      expect(pinned).toHaveClass('bg-bg')
      expect(screen.getByTestId('group-compact-header')).not.toHaveAttribute('aria-hidden')
      await userEvent.click(within(pinned).getByRole('tab', { name: /^All/ }))
      expect(within(pinned).getByRole('tab', { name: /^All/ })).toHaveAttribute('aria-selected', 'true')

      tabsTop = 300
      pane.scrollTop = 50
      fireEvent.scroll(pane)
      expect(screen.queryByTestId('group-tabs-pinned')).toBeNull()
    } finally {
      rect.mockRestore()
      window.matchMedia = mm
    }
  })

  it('keeps the pager as tall as the open list at rest, and the taller one mid-swipe (#549)', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
      return this.dataset?.tab === 'library' ? 200 : this.dataset?.tab === 'spotify' ? 600 : 0
    })
    try {
      const label = vi.fn(async () => ({ albums: [] }))
      const groups = groupByLabel(ALBUMS, {})
      render(
        <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
          <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
        </CatalogProvider>,
      )
      const pager = screen.getByTestId('group-album-pager')
      expect(pager.style.height).toBe('200px')
      fireEvent.touchStart(pager, { touches: [{ clientX: 300, clientY: 10 }] })
      expect(pager.style.height).toBe('600px')
    } finally {
      spy.mockRestore()
    }
  })

  it('counts All with a + while more pages are to come (#562)', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const label = vi.fn(async () => ({
      albums: [{ service_id: 'x1', name: 'Hail to the Thief', album_type: 'album', artists: [{ name: 'Radiohead' }] }],
      more: async () => ({ albums: [], more: null }),
    }))
    const groups = groupByLabel(ALBUMS, {})
    render(
      <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
        <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
      </CatalogProvider>,
    )
    expect(await screen.findByRole('tab', { name: 'All · 1+' })).toBeInTheDocument()
  })

  it('starts loading All as the page opens, before the tab is picked', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const label = vi.fn(async () => ({
      albums: [{ service_id: 'x1', name: 'Hail to the Thief', album_type: 'album', artists: [{ name: 'Radiohead' }] }],
    }))
    const groups = groupByLabel(ALBUMS, {})
    render(
      <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
        <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
      </CatalogProvider>,
    )
    expect(label).toHaveBeenCalledWith('Parlophone', { artists: ['Radiohead', 'Coldplay'] })
    expect(await screen.findByRole('tab', { name: 'All · 1' })).toBeInTheDocument()
    // The details follow right below the list: no room left for the
    // playback bar here, the details below keep that (#549).
    expect(screen.getByTestId('group-albums-all').className).not.toMatch(/(^|\s)pb-40(\s|$)/)
  })

  it('switches to all albums on the label', async () => {
    const { CatalogProvider } = await import('./catalog/CatalogContext')
    const { libraryIndex } = await import('../lib/catalog')
    const label = vi.fn(async () => ({
      albums: [{ service_id: 'x1', name: 'Hail to the Thief', album_type: 'album', artists: [{ name: 'Radiohead' }] }],
    }))
    const groups = groupByLabel(ALBUMS, {})
    render(
      <CatalogProvider value={{ catalog: { label }, index: libraryIndex(ALBUMS), savingIds: new Set(), onSave: vi.fn(), onOpenAlbum: vi.fn() }}>
        <LabelPage group={groups.find(g => g.key === 'parlophone')} onBack={vi.fn()} onPlay={vi.fn()} albumCollectionMap={{}} />
      </CatalogProvider>,
    )
    const tabs = screen.getByRole('tablist', { name: 'Show albums' })
    // Both lists sit side by side in one swipeable pager (#549).
    expect(screen.getByTestId('group-album-pager')).toContainElement(screen.getByTestId('group-albums-library'))
    expect(tabs).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'All' }))
    expect(await screen.findByText('Hail to the Thief')).toBeInTheDocument()
    expect(label).toHaveBeenCalledWith('Parlophone', { artists: ['Radiohead', 'Coldplay'] })
    expect(screen.getByText('Radiohead · Album')).toBeInTheDocument()
  })
})

describe('LabelPage — pinned compact header (#565)', () => {
  async function scrollTo(top, headingTop) {
    const { act } = await import('react')
    const pane = screen.getByTestId('group-page-scroll')
    const heading = screen.getByRole('heading', { name: 'Parlophone' })
    pane.getBoundingClientRect = () => ({ top: 44, bottom: 852, left: 0, right: 393, width: 393, height: 808 })
    heading.getBoundingClientRect = () => ({ top: headingTop, bottom: headingTop + 24, left: 0, right: 393, width: 393, height: 24 })
    act(() => {
      pane.scrollTop = top
      pane.dispatchEvent(new Event('scroll'))
    })
  }

  it('pins the label name and album count once the name scrolls away', async () => {
    setup()
    const compact = screen.getByTestId('group-compact-header')
    expect(compact).toHaveAttribute('aria-hidden', 'true')
    await scrollTo(300, 40)
    expect(compact).not.toHaveAttribute('aria-hidden')
    expect(within(compact).getByText('Parlophone')).toBeInTheDocument()
    expect(within(compact).getByText('3 albums')).toBeInTheDocument()
  })

  it('shows the label logo small when there is one', async () => {
    setup({ logo: { url: 'https://l/p.png', dark: false } })
    await scrollTo(300, 40)
    const compact = screen.getByTestId('group-compact-header')
    expect(compact.querySelector('img')).toHaveAttribute('src', 'https://l/p.png')
  })
})
