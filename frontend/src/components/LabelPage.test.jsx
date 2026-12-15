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

describe('LabelPage — rename / merge / undo', () => {
  it('renames the label', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /label options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /rename/i }))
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
    expect(h.onUndoAlias).toHaveBeenCalledWith('blue note')
  })

  it('has no options menu for special groups', () => {
    const groups = groupByLabel(ALBUMS, {}, { singletons: true })
    const group = groups.find(g => g.kind === 'singletons')
    setup({ group, allGroups: groups })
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
