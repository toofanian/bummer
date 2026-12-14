import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import LabelsView from './LabelsView'
import { groupByLabel } from '../lib/labels'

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

describe('groupByLabel', () => {
  it('sorts labels alphabetically with Unknown last', () => {
    const groups = groupByLabel(ALBUMS)
    expect(groups.map(g => g.name)).toEqual(['Blue Note', 'Parlophone', 'Unknown'])
  })

  it('puts albums with null, missing or blank label under Unknown', () => {
    const groups = groupByLabel([...ALBUMS, { service_id: 'a6', name: 'Blank', artists: [], label: '   ' }])
    const unknown = groups.find(g => g.name === 'Unknown')
    expect(unknown.albums.map(a => a.service_id)).toEqual(['a4', 'a5', 'a6'])
  })

  it('omits Unknown when every album has a label', () => {
    const groups = groupByLabel(ALBUMS.slice(0, 3))
    expect(groups.map(g => g.name)).toEqual(['Blue Note', 'Parlophone'])
  })
})

describe('LabelsView — label list', () => {
  it('renders one row per label with Unknown last', () => {
    render(<LabelsView {...defaultProps} />)
    const rows = screen.getAllByTestId(/^label-row-/)
    const names = rows.map(el => within(el).getByTestId('label-name').textContent)
    expect(names).toEqual(['Blue Note', 'Parlophone', 'Unknown'])
  })

  it('shows album count per label', () => {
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

  it('opens Unknown with albums lacking a label', async () => {
    render(<LabelsView {...defaultProps} />)
    await userEvent.click(screen.getByTestId('label-row-Unknown'))
    expect(screen.getByText('Dummy')).toBeInTheDocument()
    expect(screen.getByText('Old Cache Album')).toBeInTheDocument()
    expect(screen.queryByText('Kid A')).not.toBeInTheDocument()
  })
})

describe('LabelsView — album details', () => {
  it('forwards onShowDetails to the label album list', async () => {
    const onShowDetails = vi.fn()
    render(<LabelsView {...defaultProps} onShowDetails={onShowDetails} />)
    await userEvent.click(screen.getByTestId('label-row-Blue Note'))
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Blue Train' }))
    expect(onShowDetails).toHaveBeenCalledWith('a3')
  })
})

describe('LabelsView — strip covers open album details', () => {
  it('right-click on a cover in a label row opens that album', () => {
    const onShowDetails = vi.fn()
    render(<LabelsView {...defaultProps} onShowDetails={onShowDetails} />)
    const row = screen.getByTestId('label-row-Parlophone')
    within(row).getByAltText('OK Computer').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    expect(onShowDetails).toHaveBeenCalledWith('a1', expect.objectContaining({ name: 'OK Computer' }))
  })
})
