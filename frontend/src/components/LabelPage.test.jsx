import { render, screen, within } from '@testing-library/react'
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
    onRename: vi.fn(),
    onMerge: vi.fn(),
    onUndoAlias: vi.fn(),
    onMakeCollection: vi.fn().mockResolvedValue({ id: 'c1', name: 'Parlophone' }),
    onOpenCollection: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
  }
  render(
    <LabelPage
      group={group}
      allGroups={groups}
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

describe('LabelPage — header', () => {
  it('shows name and stats', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Parlophone' })).toBeInTheDocument()
    const stats = screen.getByTestId('label-stats')
    expect(stats).toHaveTextContent('3 albums')
    expect(stats).toHaveTextContent('2 artists')
    expect(stats).toHaveTextContent('1997–2000')
    expect(stats).toHaveTextContent('5 plays')
    expect(stats).toHaveTextContent('Top: Radiohead')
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

describe('LabelPage — actions', () => {
  it('plays a random album from the label', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /play a random album/i }))
    expect(h.onPlay).toHaveBeenCalledTimes(1)
    expect(['a1', 'a2', 'a3']).toContain(h.onPlay.mock.calls[0][0])
  })

  it('makes a collection with all the label albums and offers to open it', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    expect(h.onMakeCollection).toHaveBeenCalledWith('Parlophone', ['a1', 'a2', 'a3'])
    await userEvent.click(await screen.findByRole('button', { name: /open collection/i }))
    expect(h.onOpenCollection).toHaveBeenCalledWith({ id: 'c1', name: 'Parlophone' })
  })

  it('shows an error when making the collection fails', async () => {
    setup({ onMakeCollection: vi.fn().mockResolvedValue(null) })
    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    expect(await screen.findByText(/couldn.t create collection/i)).toBeInTheDocument()
  })
})

describe('LabelPage — body views', () => {
  it('defaults to By artist with artist headers sorted by album count', () => {
    setup()
    const headers = screen.getAllByTestId('label-section-header').map(h => h.textContent)
    expect(headers[0]).toMatch(/Radiohead/)
    expect(headers[1]).toMatch(/Coldplay/)
  })

  it('switches to Timeline with year headers oldest first, and persists it', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    const headers = screen.getAllByTestId('label-section-header').map(h => h.textContent)
    expect(headers[0]).toMatch(/1997/)
    expect(headers[1]).toMatch(/2000/)
    expect(localStorage.getItem('bummer.labelPageView')).toBe('timeline')
  })

  it('All shows a single album table without section headers', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.queryAllByTestId('label-section-header')).toHaveLength(0)
    expect(screen.getByText('Kid A')).toBeInTheDocument()
    expect(screen.getByText('Parachutes')).toBeInTheDocument()
  })
})

describe('LabelPage — rename / merge / undo', () => {
  it('renames the label', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /^rename/i }))
    const input = screen.getByRole('textbox', { name: /new label name/i })
    await userEvent.clear(input)
    await userEvent.type(input, 'EMI{Enter}')
    expect(h.onRename).toHaveBeenCalledWith(expect.objectContaining({ key: 'parlophone' }), 'EMI')
  })

  it('merges into another label picked from a searchable list', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /merge into/i }))
    const picker = screen.getByTestId('merge-picker')
    expect(within(picker).queryByRole('button', { name: 'Parlophone' })).not.toBeInTheDocument()
    await userEvent.type(within(picker).getByRole('textbox'), 'blue')
    await userEvent.click(within(picker).getByRole('button', { name: 'Blue Note' }))
    expect(h.onMerge).toHaveBeenCalledWith(expect.objectContaining({ key: 'parlophone' }), 'Blue Note')
  })

  it('offers undo for groups that came from an alias', async () => {
    const groups = groupByLabel(ALBUMS, { 'blue note': 'Parlophone' })
    const group = groups.find(g => g.key === 'parlophone')
    const h = setup({ group, allGroups: groups })
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /undo merge of blue note/i }))
    expect(h.onUndoAlias).toHaveBeenCalledWith('blue note', expect.objectContaining({ kind: 'merge' }))
  })

  it('has no options menu for special groups', () => {
    const groups = groupByLabel(ALBUMS, {}, { singletons: true })
    const group = groups.find(g => g.kind === 'singletons')
    setup({ group, allGroups: groups })
    expect(screen.queryByRole('button', { name: /label options/i })).not.toBeInTheDocument()
  })
})

describe('LabelPage — singletons', () => {
  it('lists albums under their label names', () => {
    const groups = groupByLabel(ALBUMS, {}, { singletons: true })
    const group = groups.find(g => g.kind === 'singletons')
    setup({ group, allGroups: groups })
    const headers = screen.getAllByTestId('label-section-header').map(h => h.textContent)
    expect(headers[0]).toMatch(/Blue Note/)
    expect(screen.getByText('Blue Train')).toBeInTheDocument()
  })
})
