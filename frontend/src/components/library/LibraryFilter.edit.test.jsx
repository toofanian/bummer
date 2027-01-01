import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import LibraryFilter from './LibraryFilter'
import { buildTagTree } from '../../lib/tagTree'

const folders = [{ id: 'f-moods', name: 'Moods', parent_tag_id: null, position: 0 }]
const collections = [
  { id: 't-calm', name: 'Calm' },
  { id: 't-love', name: 'Everything I love' },
]
const tree = buildTagTree(folders, collections, { 't-calm': ['f-moods'] })
const builtIn = { genres: [], decades: [] }

function renderFilter(props = {}) {
  const h = { onSelect: vi.fn(), onTreeDrop: vi.fn(), onCreateTag: vi.fn(), onCreateFolder: vi.fn(), onDeleteTag: vi.fn() }
  render(<LibraryFilter tree={tree} builtIn={builtIn} selected={null} {...h} {...props} />)
  return { ...h, ...props }
}

beforeEach(() => localStorage.clear())

describe('LibraryFilter Edit mode (#275)', () => {
  it('shows Edit next to + on the Tags header, and Done with no + while editing', () => {
    renderFilter()
    expect(screen.getByRole('button', { name: 'Add tag or folder' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    expect(screen.getByRole('button', { name: 'Done editing tags' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add tag or folder' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Done editing tags' }))
    expect(screen.getByRole('button', { name: 'Edit tags' })).toBeInTheDocument()
  })

  it('has no Edit button without a drop handler or without tags', () => {
    renderFilter({ onTreeDrop: undefined })
    expect(screen.queryByRole('button', { name: 'Edit tags' })).toBeNull()
  })

  it('gives every tag and folder row a drag handle while editing, and hides the tag menu', () => {
    renderFilter()
    expect(screen.queryAllByRole('button', { name: /^Drag / })).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: /^More for / }).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    const handles = screen.getAllByRole('button', { name: /^Drag / }).map(b => b.getAttribute('aria-label'))
    expect(handles).toEqual(['Drag Moods', 'Drag Everything I love'])
    expect(screen.queryAllByRole('button', { name: /^More for / })).toHaveLength(0)
  })

  it('does not change the filter when a row is tapped while editing, but a folder still opens', () => {
    const h = renderFilter()
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    const tree = screen.getByRole('tree', { name: 'Tags' })
    fireEvent.click(within(tree).getByText('Everything I love'))
    fireEvent.click(within(tree).getByText('Moods'))
    expect(h.onSelect).not.toHaveBeenCalled()
    expect(within(tree).getByText('Calm')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drag Calm' })).toBeInTheDocument()
  })
})

describe('folder rows show open or closed (#275 follow-up)', () => {
  it('has no chevron: the folder icon opens and closes it and is drawn open when open', () => {
    renderFilter()
    const toggle = screen.getByRole('button', { name: 'Expand Moods' })
    expect(toggle.querySelector('svg[data-open]')).toBeNull()
    expect(document.querySelectorAll('[data-testid="tree-row-folder-f-moods"] svg').length).toBe(1)
    fireEvent.click(toggle)
    const open = screen.getByRole('button', { name: 'Collapse Moods' })
    expect(open.querySelector('svg[data-open="true"]')).not.toBeNull()
    expect(screen.getByText('Calm')).toBeInTheDocument()
  })
})

describe('renaming a tag in Edit mode (#283)', () => {
  function startRename(name) {
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText(name))
    return screen.getByRole('textbox', { name: `Rename ${name}` })
  }

  it('tapping a tag while editing turns its name into a box; Enter saves the new name', () => {
    const h = renderFilter({ onRenameTag: vi.fn() })
    const input = startRename('Everything I love')
    expect(input).toHaveValue('Everything I love')
    fireEvent.change(input, { target: { value: '  All-time  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(h.onRenameTag).toHaveBeenCalledWith('t-love', 'All-time')
    expect(screen.queryByRole('textbox', { name: /^Rename / })).toBeNull()
    expect(h.onSelect).not.toHaveBeenCalled()
  })

  it('saves when the box loses focus', () => {
    const h = renderFilter({ onRenameTag: vi.fn() })
    const input = startRename('Everything I love')
    fireEvent.change(input, { target: { value: 'Favorites' } })
    fireEvent.blur(input)
    expect(h.onRenameTag).toHaveBeenCalledWith('t-love', 'Favorites')
  })

  it('Escape, an empty name or the same name saves nothing', () => {
    const h = renderFilter({ onRenameTag: vi.fn() })
    let input = startRename('Everything I love')
    fireEvent.change(input, { target: { value: 'Nope' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: /^Rename / })).toBeNull()
    expect(screen.getByRole('button', { name: 'Done editing tags' })).toBeInTheDocument()

    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Everything I love'))
    input = screen.getByRole('textbox', { name: 'Rename Everything I love' })
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Everything I love'))
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Rename Everything I love' }), { key: 'Enter' })
    expect(h.onRenameTag).not.toHaveBeenCalled()
  })

  it('tapping a folder while editing still only opens it', () => {
    renderFilter({ onRenameTag: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Moods'))
    expect(screen.queryByRole('textbox', { name: /^Rename / })).toBeNull()
    expect(screen.getByText('Calm')).toBeInTheDocument()
  })

  it('the tag menu has no "Open tag page" any more', () => {
    renderFilter()
    fireEvent.click(screen.getByRole('button', { name: 'More for Everything I love' }))
    expect(screen.queryByRole('menuitem', { name: 'Open tag page' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Delete tag' })).toBeInTheDocument()
  })
})

describe('Edit and Done sit in the same spot (#275 follow-up)', () => {
  it('keeps + in place but hidden while editing, so Done takes Edit’s place', () => {
    renderFilter()
    const plus = screen.getByRole('button', { name: 'Add tag or folder' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    expect(plus.isConnected).toBe(true)
    expect(plus.closest('[style*="visibility"]')).not.toBeNull()
  })
})

describe('the Filter sheet while editing (#439)', () => {
  it('stops swiping between tabs, so dragging a tag never turns the page', async () => {
    const { swipeToPage } = await import('../../test/swipe')
    const onTabChange = vi.fn()
    renderFilter({ variant: 'sheet', selected: [], onTabChange, total: 0, onDone: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    swipeToPage(screen.getByRole('tree', { name: 'Tags' }), 1)
    await new Promise(r => setTimeout(r, 200))
    expect(onTabChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Done editing tags' }))
    swipeToPage(screen.getByRole('tree', { name: 'Tags' }), 1)
    await vi.waitFor(() => expect(onTabChange).toHaveBeenCalledWith('rotation'))
  })
})

describe('slim New and Edit pills in the Filter sheet (#495)', () => {
  it('keeps the pills short with a full-size tap area', () => {
    renderFilter({ variant: 'sheet', selected: [], total: 0, onDone: vi.fn() })
    for (const name of ['Add tag or folder', 'Edit tags']) {
      const b = screen.getByRole('button', { name })
      expect(b.className).toContain('h-[26px]')
      expect(b.className).toContain('tap-target')
    }
  })
})
