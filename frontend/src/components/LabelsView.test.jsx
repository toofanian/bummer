import { render, screen, within, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import LabelsView from './LabelsView'
import { stubLayout } from '../test/layout'
import { resetSavedScrollPositions } from '../hooks/useVirtualRows'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: '/rc1.jpg', release_date: '1997', added_at: '2024-01-01', total_tracks: 12 },
  { service_id: 'a2', name: 'Kid A', artists: ['Radiohead'], label: 'Parlophone', image_url: '/rc2.jpg', release_date: '2000', added_at: '2024-02-01', total_tracks: 10 },
  { service_id: 'a3', name: 'Blue Train', artists: ['John Coltrane'], label: 'Blue Note', image_url: '/jc1.jpg', release_date: '1958', added_at: '2024-03-01', total_tracks: 5 },
  { service_id: 'a4', name: 'Dummy', artists: ['Portishead'], label: null, image_url: '/ph1.jpg', release_date: '1994', added_at: '2024-04-01', total_tracks: 11 },
  { service_id: 'a5', name: 'Old Cache Album', artists: ['Someone'], image_url: '/oc.jpg', release_date: '2001', added_at: '2024-05-01', total_tracks: 9 },
]

const defaultProps = {
  albums: ALBUMS,
  search: '',
  onFetchTracks: vi.fn().mockResolvedValue([]),
  onPlay: vi.fn(),
  onPlayTrack: vi.fn(),
  playingId: null,
  playingTrackName: null,
  albumCollectionMap: {},
}

beforeEach(() => {
  localStorage.clear()
})

const sortButton = name => within(screen.getByRole('group', { name: /sort labels/i })).getByRole('button', { name })

const rowNames = () =>
  screen.getAllByTestId(/^label-row-/).map(el => within(el).getByTestId('label-name').textContent)

describe('LabelsView — label list', () => {
  it('renders labels by most albums, with Singletons then Unknown last', () => {
    render(<LabelsView {...defaultProps} />)
    expect(rowNames()).toEqual(['Parlophone', 'Singletons', 'Unknown'])
  })

  it('shows one-album labels as rows when singletons are turned off, and persists it', async () => {
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByRole('checkbox', { name: /show single-album labels/i }))
    expect(rowNames()).toEqual(['Parlophone', 'Blue Note', 'Unknown'])
    expect(localStorage.getItem('bummer.labelsSingletons')).toBe('false')
  })

  it('keeps all five sorts, including Era (#250 removes Era from Artists only)', () => {
    render(<LabelsView {...defaultProps} />)
    const group = screen.getByRole('group', { name: /sort labels/i })
    expect(within(group).getAllByRole('button').map(b => b.textContent))
      .toEqual(['Albums', 'Plays', 'Recent', 'A–Z', 'Era'])
  })

  it('sorts A–Z and persists the sort', async () => {
    localStorage.setItem('bummer.labelsSingletons', 'false')
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(sortButton('A–Z'))
    expect(rowNames()).toEqual(['Blue Note', 'Parlophone', 'Unknown'])
    expect(localStorage.getItem('bummer.labelsSort')).toBe('az')
  })

  it('sorts by most played', async () => {
    localStorage.setItem('bummer.labelsSingletons', 'false')
    render(<LabelsView {...defaultProps} listenCounts={{ a3: 9 }} />)
    await userEvent.click(sortButton('Plays'))
    expect(rowNames()).toEqual(['Blue Note', 'Parlophone', 'Unknown'])
  })

  it('shows only the album count in the stat line, no date range', () => {
    render(<LabelsView {...defaultProps} />)
    const row = screen.getByTestId('label-row-Parlophone')
    expect(row).toHaveTextContent('2 albums')
    expect(row).not.toHaveTextContent('1997')
  })

  it('applies aliases to grouping', () => {
    render(<LabelsView {...defaultProps} aliases={{ 'blue note': 'Parlophone' }} />)
    expect(rowNames()).toEqual(['Parlophone', 'Unknown'])
    expect(screen.getByTestId('label-row-Parlophone')).toHaveTextContent('3 albums')
  })

  it('shows album count per label', () => {
    localStorage.setItem('bummer.labelsSingletons', 'false')
    render(<LabelsView {...defaultProps} />)
    expect(screen.getByTestId('label-row-Parlophone')).toHaveTextContent('2 albums')
    expect(screen.getByTestId('label-row-Blue Note')).toHaveTextContent('1 album')
  })

  it('shows album art for each label row', () => {
    render(<LabelsView {...defaultProps} />)
    const images = screen.getByTestId('label-row-Parlophone').querySelectorAll('img')
    expect(images.length).toBe(2)
    expect(images[0].src).toContain('/rc1.jpg')
  })

  it('filters by label name', () => {
    localStorage.setItem('bummer.labelsSingletons', 'false')
    render(<LabelsView {...defaultProps} search="blue" />)
    const rows = screen.getAllByTestId(/^label-row-/)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Blue Note')
  })

  it('filters by album or artist name within a label', () => {
    render(<LabelsView {...defaultProps} search="radiohead" />)
    const rows = screen.getAllByTestId(/^label-row-/)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Parlophone')
  })

  it('shows empty state when nothing matches', () => {
    render(<LabelsView {...defaultProps} search="zzzz" />)
    expect(screen.queryAllByTestId(/^label-row-/)).toHaveLength(0)
    expect(screen.getByText(/no labels found/i)).toBeInTheDocument()
  })
})

describe('LabelsView — label detail', () => {
  it('opens the label albums on click and returns with Back', async () => {
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('label-row-Parlophone'))
    expect(screen.getByRole('heading', { name: 'Parlophone' })).toBeInTheDocument()
    expect(screen.getByText('OK Computer')).toBeInTheDocument()
    expect(screen.getByText('Kid A')).toBeInTheDocument()
    expect(screen.queryByText('Blue Train')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.getAllByTestId(/^label-row-/)).toHaveLength(3)
  })

  it('renames a label through the page and follows it to the new name', async () => {
    const onSetAlias = vi.fn()
    const { rerender } = render(<LabelsView {...defaultProps} onSetAlias={onSetAlias} />)
    await userEvent.click(screen.getByTestId('label-row-Parlophone'))
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /rename/i }))
    const input = screen.getByRole('textbox', { name: /new label name/i })
    await userEvent.clear(input)
    await userEvent.type(input, 'EMI{Enter}')
    expect(onSetAlias).toHaveBeenCalledWith('parlophone', 'EMI')
    rerender(<LabelsView {...defaultProps} onSetAlias={onSetAlias} aliases={{ parlophone: 'EMI' }} />)
    expect(screen.getByRole('heading', { name: 'EMI' })).toBeInTheDocument()
  })

  it('undoes a merge via onDeleteAlias', async () => {
    const onDeleteAlias = vi.fn()
    render(<LabelsView {...defaultProps} aliases={{ 'blue note': 'Parlophone' }} onDeleteAlias={onDeleteAlias} />)
    await userEvent.click(screen.getByTestId('label-row-Parlophone'))
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /undo merge of blue note/i }))
    expect(onDeleteAlias).toHaveBeenCalledWith('blue note')
  })

  it('opens Unknown with albums lacking a label', async () => {
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('label-row-Unknown'))
    expect(screen.getByText('Dummy')).toBeInTheDocument()
    expect(screen.getByText('Old Cache Album')).toBeInTheDocument()
    expect(screen.queryByText('Kid A')).not.toBeInTheDocument()
  })
})

describe('LabelsView — grid', () => {
  it('toggles to a grid of mosaic tiles and persists it', async () => {
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByRole('button', { name: /grid view/i }))
    const tile = screen.getByTestId('label-tile-Parlophone')
    expect(within(tile).getByTestId('cover-mosaic')).toBeInTheDocument()
    expect(tile).toHaveTextContent('Parlophone')
    expect(tile).toHaveTextContent('2 albums')
    expect(screen.queryAllByTestId(/^label-row-/)).toHaveLength(0)
    expect(localStorage.getItem('bummer.labelsView')).toBe('grid')
  })

  it('restores grid mode and opens a label from a tile', async () => {
    localStorage.setItem('bummer.labelsView', 'grid')
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('label-tile-Parlophone'))
    expect(screen.getByRole('heading', { name: 'Parlophone' })).toBeInTheDocument()
  })
})

describe('LabelsView — album page', () => {
  it('clicking an album on a label page opens the album page', async () => {
    const onOpenAlbum = vi.fn()
    render(<LabelsView {...defaultProps} onOpenAlbum={onOpenAlbum} />)
    await userEvent.click(screen.getByTestId('label-row-Parlophone'))
    await userEvent.click(screen.getByText('Kid A'))
    expect(onOpenAlbum).toHaveBeenCalledWith('a2', expect.objectContaining({ name: 'Kid A' }))
  })
})

describe('LabelsView — virtualized (#248)', () => {
  // 600 labels, 2 albums each, named so A–Z order is numeric.
  const many = Array.from({ length: 1200 }, (_, i) => ({
    service_id: `m${i}`, name: `Album ${i}`, artists: ['X'],
    label: `Label ${String(Math.floor(i / 2)).padStart(3, '0')}`,
    image_url: `/m${i}.jpg`, release_date: '2001', added_at: '2024-01-01', total_tracks: 9,
  }))
  let unstub
  beforeEach(() => {
    unstub = stubLayout({ viewport: 600, row: 63 })
    resetSavedScrollPositions()
    localStorage.setItem('bummer.labelsSort', 'az')
  })
  afterEach(() => unstub())

  function renderInScroller() {
    render(
      <div data-scroller="" data-testid="scroller" style={{ overflowY: 'auto' }}>
        <LabelsView {...defaultProps} albums={many} />
      </div>,
    )
    return screen.getByTestId('scroller')
  }

  function scrollTo(el, top) {
    act(() => {
      el.scrollTop = top
      fireEvent.scroll(el)
    })
  }

  it('renders only the label rows near the viewport', () => {
    const scroller = renderInScroller()
    expect(screen.getAllByTestId(/^label-row-/).length).toBeLessThan(40)
    scrollTo(scroller, 63 * 400)
    expect(screen.getByTestId('label-row-Label 400')).toBeInTheDocument()
    expect(screen.queryByTestId('label-row-Label 000')).not.toBeInTheDocument()
  })

  it('renders only the rows of tiles near the viewport in grid mode', () => {
    localStorage.setItem('bummer.labelsView', 'grid')
    const scroller = renderInScroller()
    const tiles = screen.getAllByTestId(/^label-tile-/)
    expect(tiles.length).toBeLessThan(120)
    expect(tiles[0]).toHaveAttribute('data-testid', 'label-tile-Label 000')
    // jsdom is 1024px wide: 6 columns, all in one row element.
    expect(tiles[5].parentElement).toBe(tiles[0].parentElement)
    expect(tiles[6].parentElement).not.toBe(tiles[0].parentElement)
    scrollTo(scroller, 10000)
    const first = screen.getAllByTestId(/^label-tile-/)[0].getAttribute('data-testid')
    expect(Number(first.slice(-3))).toBeGreaterThan(200)
    expect(Number(first.slice(-3)) % 6).toBe(0)
    expect(screen.queryByTestId('label-tile-Label 000')).not.toBeInTheDocument()
  })
})
