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

  it('adds and removes a tag', () => {
    const h = renderPicker()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sunday coffee' }))
    expect(h.onToggle).toHaveBeenCalledWith('t2', true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Run club' }))
    expect(h.onToggle).toHaveBeenCalledWith('t1', false)
    expect(h.onClose).not.toHaveBeenCalled()
  })

  it('searches tags', () => {
    renderPicker()
    fireEvent.change(screen.getByPlaceholderText('Find a tag…'), { target: { value: 'sun' } })
    expect(screen.queryByRole('checkbox', { name: 'Run club' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sunday coffee' })).toBeInTheDocument()
  })

  it('makes a new tag from the search text', () => {
    const h = renderPicker()
    fireEvent.change(screen.getByPlaceholderText('Find a tag…'), { target: { value: 'Late night' } })
    fireEvent.click(screen.getByRole('button', { name: 'New tag “Late night”' }))
    expect(h.onCreate).toHaveBeenCalledWith('Late night')
  })

  it('asks for a name when New tag is pressed with no search text', () => {
    const h = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: 'New tag' }))
    const input = screen.getByPlaceholderText('New tag name')
    fireEvent.change(input, { target: { value: 'Car' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(h.onCreate).toHaveBeenCalledWith('Car')
  })

  it('closes on Escape and on a click outside', () => {
    const h = renderPicker()
    fireEvent.keyDown(screen.getByPlaceholderText('Find a tag…'), { key: 'Escape' })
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
    expect(rows()).toEqual(['Moods', 'No folder'])
    expect(screen.getByRole('button', { name: 'Moods' })).toHaveAttribute('aria-expanded', 'false')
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
    fireEvent.change(screen.getByRole('textbox', { name: 'Find a tag' }), { target: { value: 'Gym' } })
    fireEvent.click(screen.getByRole('button', { name: 'New tag “Gym”' }))
    expect(onCreate).toHaveBeenCalledWith('Gym')
    const withGym = { ...tree, tags: [...tree.tags, { kind: 'tag', id: 't9', name: 'Gym' }] }
    rerender(<TagPicker album={album} collections={[...all, { id: 't9', name: 'Gym' }]} tree={withGym} albumCollectionMap={{ a1: ['t9'] }} onToggle={vi.fn()} onCreate={onCreate} onClose={vi.fn()} />)
    expect(screen.getByRole('checkbox', { name: 'Gym' })).toBeChecked()
  })

  it('search keeps the folders of the tags that match', () => {
    render(<TagPicker album={album} collections={all} tree={tree} albumCollectionMap={{}} onToggle={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Find a tag' }), { target: { value: 'sun' } })
    expect(rows()).toEqual(['Moods', 'Calm', 'Sunday coffee'])
  })
})
