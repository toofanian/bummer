import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import TagPicker from './TagPicker'

const album = { service_id: 'a1', name: 'Brass Republic', artists: ['Kwame'], image_url: null }
const collections = [
  { id: 't1', name: 'Run club', album_count: 15 },
  { id: 't2', name: 'Sunday coffee', album_count: 12 },
]

function renderPicker(props = {}) {
  const handlers = { onToggle: vi.fn(), onCreate: vi.fn(), onClose: vi.fn() }
  render(
    <TagPicker
      album={album}
      collections={collections}
      albumCollectionMap={{ a1: ['t1'] }}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
})

describe('TagPicker', () => {
  it('shows the album, its tag count and every tag with a checkbox', () => {
    renderPicker()
    const picker = screen.getByRole('dialog', { name: 'Tags for Brass Republic' })
    expect(picker).toHaveTextContent('1 tag')
    expect(within(picker).getByRole('checkbox', { name: 'Run club' })).toBeChecked()
    expect(within(picker).getByRole('checkbox', { name: 'Sunday coffee' })).not.toBeChecked()
    expect(picker).toHaveTextContent('15')
  })

  it('the album count sits flush right, after the check, like the folder chevrons (#553)', () => {
    renderPicker()
    for (const row of screen.getAllByTestId('tag-picker-row')) {
      expect(row.lastElementChild).toHaveAttribute('data-testid', 'tag-count')
    }
    expect(screen.getAllByTestId('tag-count').map(c => c.textContent)).toEqual(['15', '12'])
  })

  it('adds and removes a tag', () => {
    const h = renderPicker()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sunday coffee' }))
    expect(h.onToggle).toHaveBeenCalledWith('t2', true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Run club' }))
    expect(h.onToggle).toHaveBeenCalledWith('t1', false)
    expect(h.onClose).not.toHaveBeenCalled()
  })

  it('one field finds a tag and makes one (#462)', () => {
    renderPicker()
    const field = screen.getByRole('textbox', { name: 'Search tags' })
    expect(field).toHaveAttribute('placeholder', 'Search tags')
    expect(field).toHaveAttribute('enterkeyhint', 'done')
    // No second "new tag" box anywhere.
    expect(screen.queryByRole('button', { name: 'New tag' })).not.toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'sun' } })
    expect(screen.queryByRole('checkbox', { name: 'Run club' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sunday coffee' })).toBeInTheDocument()
  })

  it('a visible Create button, right under the field, makes the typed tag', () => {
    const h = renderPicker()
    const field = screen.getByRole('textbox', { name: 'Search tags' })
    fireEvent.change(field, { target: { value: 'Late night' } })
    const create = screen.getByRole('button', { name: 'Create tag “Late night”' })
    // Above the list, so the phone keyboard never covers it.
    expect(create.compareDocumentPosition(screen.getByTestId('tag-picker-list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(create)
    expect(h.onCreate).toHaveBeenCalledWith('Late night')
    expect(field).toHaveValue('')
  })

  it('says nothing matches only while searching, not when folders are closed', () => {
    render(<TagPicker album={album} collections={[{ id: 't3', name: 'Rainy' }]} tree={{ folders: [{ kind: 'folder', id: 'f1', name: 'Moods', children: [{ kind: 'tag', id: 't3', name: 'Rainy' }] }], tags: [] }} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByText('No tags match.')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'zzz' } })
    expect(screen.getByText('No tags match.')).toBeInTheDocument()
  })

  it('Enter makes the typed tag too', () => {
    const h = renderPicker()
    const field = screen.getByRole('textbox', { name: 'Search tags' })
    fireEvent.change(field, { target: { value: 'Car' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(h.onCreate).toHaveBeenCalledWith('Car')
  })

  it('no Create button when a tag already has that name: pick it instead', () => {
    const h = renderPicker()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'sunday COFFEE' } })
    expect(screen.queryByRole('button', { name: /^Create tag/ })).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search tags' }), { key: 'Enter' })
    expect(h.onCreate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sunday coffee' }))
    expect(h.onToggle).toHaveBeenCalledWith('t2', true)
  })

  it('closes on Escape and on a click outside', () => {
    const h = renderPicker()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search tags' }), { key: 'Escape' })
    expect(h.onClose).toHaveBeenCalledTimes(1)
    fireEvent.pointerDown(screen.getByTestId('tag-picker-backdrop'))
    expect(h.onClose).toHaveBeenCalledTimes(2)
  })
})

describe('TagPicker with the tag tree (#354)', () => {
  const all = [
    { id: 't1', name: 'Run club', album_count: 15 },
    { id: 't2', name: 'Sunday coffee', album_count: 12 },
    { id: 't3', name: 'Rainy', album_count: 3 },
  ]
  const tree = {
    folders: [
      { kind: 'folder', id: 'f1', name: 'Moods', children: [
        { kind: 'folder', id: 'f2', name: 'Calm', children: [{ kind: 'tag', id: 't2', name: 'Sunday coffee' }] },
        { kind: 'tag', id: 't3', name: 'Rainy' },
      ] },
    ],
    tags: [{ kind: 'tag', id: 't1', name: 'Run club' }],
  }
  const rows = () => screen.getAllByTestId('tag-picker-row').map(r => r.textContent.replace(/\d+$/, ''))

  const open = name => fireEvent.click(screen.getByRole('button', { name }))

  it('starts with folders closed, in the Tags page order, loose tags under No folder', () => {
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{ a1: ['t1'] }} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    // The album's own tag shows first (#554), then the closed folders.
    expect(rows()).toEqual(['Run club', 'Moods', 'No folder'])
    expect(screen.getByRole('button', { name: 'Moods' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the tags the album is in at the top, checked, with their folder path (#554)', () => {
    const onToggle = vi.fn()
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{ a1: ['t2', 't1'] }} onToggle={onToggle} onCreate={vi.fn()} onClose={vi.fn()} />)
    expect(rows()).toEqual(['Sunday coffeeMoods›Calm', 'Run club', 'Moods', 'No folder'])
    expect(screen.getByRole('separator')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sunday coffee' })).toBeChecked()
    // Unchecking keeps the row in place, so a slip can be undone.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sunday coffee' }))
    expect(onToggle).toHaveBeenCalledWith('t2', false)
  })

  it('a row unchecked from the top stays there until the sheet is opened again (#554)', () => {
    const props = { album, collections: all, tree, onToggle: vi.fn(), onCreate: vi.fn(), onClose: vi.fn() }
    const { rerender } = render(<TagPicker {...props} albumCollectionMap={{ a1: ['t3'] }} />)
    rerender(<TagPicker {...props} albumCollectionMap={{ a1: [] }} />)
    expect(rows()).toEqual(['RainyMoods', 'Moods', 'No folder'])
    expect(screen.getByRole('checkbox', { name: 'Rainy' })).not.toBeChecked()
  })

  it('no top section for an album with no tags, nor while searching (#554)', () => {
    const { rerender } = render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    expect(rows()).toEqual(['Moods', 'No folder'])
    expect(screen.queryByRole('separator')).toBeNull()
    rerender(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{ a1: ['t1'] }} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'run' } })
    expect(screen.getAllByRole('checkbox').map(c => c.getAttribute('aria-label'))).toEqual(['Run club'])
    expect(screen.queryByRole('separator')).toBeNull()
  })

  it('a tap opens a folder and a second tap closes it', () => {
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    open('Moods')
    expect(rows()).toEqual(['Moods', 'Calm', 'Rainy', 'No folder'])
    open('Calm')
    expect(rows()).toEqual(['Moods', 'Calm', 'Sunday coffee', 'Rainy', 'No folder'])
    open('Moods')
    expect(rows()).toEqual(['Moods', 'No folder'])
  })

  it('a tag in a folder still toggles', () => {
    const onToggle = vi.fn()
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={onToggle} onCreate={vi.fn()} onClose={vi.fn()} />)
    open('Moods')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Rainy' }))
    expect(onToggle).toHaveBeenCalledWith('t3', true)
  })

  it('a new tag shows open under No folder', () => {
    const onCreate = vi.fn()
    const { rerender } = render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={onCreate} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'Gym' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create tag “Gym”' }))
    expect(onCreate).toHaveBeenCalledWith('Gym')
    const withGym = { ...tree, tags: [...tree.tags, { kind: 'tag', id: 't9', name: 'Gym' }] }
    rerender(<TagPicker album={album} collections={[...all, { id: 't9', name: 'Gym' }]} tree={withGym} albumCollectionMap={{ a1: ['t9'] }} onToggle={vi.fn()} onCreate={onCreate} onClose={vi.fn()} />)
    expect(screen.getByRole('checkbox', { name: 'Gym' })).toBeChecked()
  })

  it('search shows each match on one line, its folders as a breadcrumb (#462)', () => {
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'sun' } })
    expect(screen.getAllByRole('checkbox').map(c => c.getAttribute('aria-label'))).toEqual(['Sunday coffee'])
    const row = screen.getAllByTestId('tag-picker-row')[0]
    expect(within(row).getByTestId('tag-path')).toHaveTextContent('Moods›Calm')
    // No folder rows while searching; loose tags have no breadcrumb.
    fireEvent.change(screen.getByRole('textbox', { name: 'Search tags' }), { target: { value: 'r' } })
    expect(screen.getAllByRole('checkbox').map(c => c.getAttribute('aria-label'))).toEqual(['Run club', 'Rainy'])
    expect(screen.queryByRole('button', { name: 'Moods' })).toBeNull()
    expect(within(screen.getAllByTestId('tag-picker-row')[0]).queryByTestId('tag-path')).toBeNull()
  })
})
