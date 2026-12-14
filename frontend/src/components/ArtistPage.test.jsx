import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ArtistPage from './ArtistPage'
import { groupByArtist } from '../lib/artists'

const ALBUMS = [
  { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: '/1.jpg', release_date: '1997', added_at: '2024-01-01' },
  { service_id: 'a2', name: 'Kid A', artists: ['Radiohead'], label: 'Parlophone Records', image_url: '/2.jpg', release_date: '2000', added_at: '2024-02-01' },
  { service_id: 'a3', name: 'In Rainbows', artists: ['Radiohead'], label: 'XL Recordings', image_url: '/3.jpg', release_date: '2007-10-10', added_at: '2024-03-01' },
  { service_id: 'b1', name: 'Blue Train', artists: ['John Coltrane'], label: 'Blue Note', image_url: '/4.jpg', release_date: '1958', added_at: '2024-03-01' },
  { service_id: 'p1', name: 'Dummy', artists: ['Portishead'], label: 'Go! Beat', image_url: '/5.jpg', release_date: '1994', added_at: '2024-03-01' },
]

function setup(props = {}, { singletons = false } = {}) {
  const groups = groupByArtist(ALBUMS, {}, { singletons })
  const group = props.group ?? groups.find(g => g.name === 'Radiohead')
  const handlers = {
    onBack: vi.fn(),
    onPlay: vi.fn(),
    onMakeCollection: vi.fn().mockResolvedValue({ id: 'c1', name: 'Radiohead' }),
    onOpenCollection: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
  }
  render(
    <ArtistPage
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

const headers = () => screen.getAllByTestId('artist-section-header').map(h => h.firstChild.textContent)

describe('ArtistPage — header', () => {
  it('shows name, profile image and stats', () => {
    setup({ imageUrl: '/rh.jpg' })
    expect(screen.getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(screen.getByAltText('Radiohead').src).toContain('/rh.jpg')
    const stats = screen.getByTestId('artist-stats')
    expect(stats).toHaveTextContent('3 albums')
    expect(stats).toHaveTextContent('2 labels')
    expect(stats).toHaveTextContent('1997–2007')
    expect(stats).toHaveTextContent('5 plays')
    expect(stats).toHaveTextContent('Top label: Parlophone')
  })

  it('goes back', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(h.onBack).toHaveBeenCalled()
  })

  it('plays a random album by the artist', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /play a random album/i }))
    expect(['a1', 'a2', 'a3']).toContain(h.onPlay.mock.calls[0][0])
  })

  it('makes a collection named after the artist and offers to open it', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    expect(h.onMakeCollection).toHaveBeenCalledWith('Radiohead', ['a1', 'a2', 'a3'])
    await userEvent.click(await screen.findByRole('button', { name: /open collection/i }))
    expect(h.onOpenCollection).toHaveBeenCalledWith({ id: 'c1', name: 'Radiohead' })
  })

  it('shows an error when making the collection fails', async () => {
    setup({ onMakeCollection: vi.fn().mockResolvedValue(null) })
    await userEvent.click(screen.getByRole('button', { name: /make a collection/i }))
    expect(await screen.findByText(/couldn’t create collection/i)).toBeInTheDocument()
  })
})

describe('ArtistPage — body views', () => {
  it('defaults to Timeline with year headers oldest first', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-pressed', 'true')
    expect(headers()).toEqual(['1997', '2000', '2007'])
  })

  it('switches to By label using cleaned label names, and persists it', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'By label' }))
    expect(headers()).toEqual(['Parlophone', 'XL Recordings'])
    expect(localStorage.getItem('bummer.artistPageView')).toBe('label')
  })

  it('applies label aliases in By label', async () => {
    setup({ labelAliases: { xl: 'Parlophone' } })
    await userEvent.click(screen.getByRole('button', { name: 'By label' }))
    expect(headers()).toEqual(['Parlophone'])
  })

  it('All shows a single album table without section headers', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.queryAllByTestId('artist-section-header')).toHaveLength(0)
    expect(screen.getByText('OK Computer')).toBeInTheDocument()
    expect(screen.getByText('In Rainbows')).toBeInTheDocument()
  })
})

describe('ArtistPage — single-album bucket', () => {
  it('lists albums under their artist names and drops the top-label stat', () => {
    const group = groupByArtist(ALBUMS, {}, { singletons: true }).find(g => g.kind === 'singletons')
    setup({ group })
    expect(screen.getByRole('heading', { name: 'Single-album artists' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'By artist' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'By label' })).not.toBeInTheDocument()
    expect(screen.getByTestId('artist-stats')).toHaveTextContent('2 artists')
  })

  it('By artist sections the bucket by artist', async () => {
    const group = groupByArtist(ALBUMS, {}, { singletons: true }).find(g => g.kind === 'singletons')
    setup({ group })
    await userEvent.click(screen.getByRole('button', { name: 'By artist' }))
    expect(headers()).toEqual(['John Coltrane', 'Portishead'])
  })
})

describe('ArtistPage — rename and merge (#228)', () => {
  it('has a ⋯ menu with Rename and Merge into…', async () => {
    const onRename = vi.fn()
    const allGroups = groupByArtist(ALBUMS)
    setup({ allGroups, onRename })
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
    expect(screen.getByRole('menuitem', { name: /merge into/i })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitem', { name: /^rename/i }))
    const input = screen.getByRole('textbox', { name: /new artist name/i })
    await userEvent.clear(input)
    await userEvent.type(input, 'On a Friday{Enter}')
    expect(onRename).toHaveBeenCalledWith(expect.objectContaining({ key: 'radiohead' }), 'On a Friday')
  })

  it('merge picker lists other artists only', async () => {
    const onMerge = vi.fn()
    setup({ allGroups: groupByArtist(ALBUMS), onMerge })
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /merge into/i }))
    const picker = screen.getByTestId('merge-picker')
    expect(within(picker).queryByRole('button', { name: 'Radiohead' })).not.toBeInTheDocument()
    await userEvent.type(within(picker).getByRole('textbox', { name: /search artists/i }), 'port')
    expect(within(picker).queryByRole('button', { name: 'John Coltrane' })).not.toBeInTheDocument()
    await userEvent.click(within(picker).getByRole('button', { name: 'Portishead' }))
    expect(onMerge).toHaveBeenCalledWith(expect.objectContaining({ key: 'radiohead' }), 'Portishead')
  })

  it('offers undo for merged-in artists', async () => {
    const onUndoAlias = vi.fn()
    const aliases = { portishead: 'Radiohead' }
    const groups = groupByArtist(ALBUMS, aliases)
    setup({ group: groups.find(g => g.name === 'Radiohead'), allGroups: groups, onUndoAlias })
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /undo merge of portishead/i }))
    expect(onUndoAlias).toHaveBeenCalledWith('portishead', expect.objectContaining({ kind: 'merge' }))
  })

  it('words the undo of a rename as a rename', async () => {
    const groups = groupByArtist(ALBUMS, { radiohead: 'On a Friday' })
    setup({ group: groups.find(g => g.name === 'On a Friday'), allGroups: groups, onUndoAlias: vi.fn() })
    await userEvent.click(screen.getByRole('button', { name: /artist options/i }))
    expect(screen.getByRole('menuitem', { name: /undo rename \(was radiohead\)/i })).toBeInTheDocument()
  })

  it('has no menu on the single-album bucket', () => {
    const group = groupByArtist(ALBUMS, {}, { singletons: true }).find(g => g.kind === 'singletons')
    setup({ group, allGroups: groupByArtist(ALBUMS) })
    expect(screen.queryByRole('button', { name: /artist options/i })).not.toBeInTheDocument()
  })

  it('By artist in the bucket uses artist aliases', async () => {
    const albums = [
      { service_id: 's1', name: 'S1', artists: ['Solo Name'], release_date: '2001' },
      { service_id: 's2', name: 'S2', artists: ['Solo Name & the Band'], release_date: '2002' },
    ]
    const group = { key: '__singletons', name: 'Single-album artists', kind: 'singletons', albums, aliasedFrom: [] }
    setup({ group, artistAliases: { 'solo name & the band': 'Solo Name' } })
    await userEvent.click(screen.getByRole('button', { name: 'By artist' }))
    expect(headers()).toEqual(['Solo Name'])
    expect(screen.getByTestId('artist-stats')).toHaveTextContent('1 artist')
  })
})
