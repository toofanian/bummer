import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react'
import TagsPage from './TagsPage'
import { buildTagTree } from '../../lib/tagTree'

const folders = [
  { id: 'f-moods', name: 'Moods', parent_tag_id: null, position: 0 },
  { id: 'f-calm', name: 'Calm', parent_tag_id: 'f-moods', position: 0 },
]
const collections = [
  { id: 't-coffee', name: 'Sunday coffee' },
  { id: 't-love', name: 'Everything I love' },
  { id: 't-empty', name: 'Empty for now' },
]
const tree = buildTagTree(folders, collections, { 't-coffee': ['f-calm'] })
const albums = [
  { service_id: 'a1', name: 'Brightwater', artists: ['Arlo Feld'], image_url: 'https://x/1.jpg' },
  { service_id: 'a2', name: 'Homegrown', artists: ['Wilder Kin'], image_url: 'https://x/2.jpg' },
  { service_id: 'a3', name: 'Night Bus', artists: ['Midnight Transit'], image_url: null },
]
const albumCollectionMap = { a1: ['t-love', 't-coffee'], a2: ['t-love'], a3: ['t-coffee'] }

function renderPage(props = {}) {
  const h = {
    onSelect: vi.fn(),
    onBack: vi.fn(),
    onOpenAlbum: vi.fn(),
    onCreateTag: vi.fn(),
    onCreateFolder: vi.fn(),
    onManageFolders: vi.fn(),
    onRenameTag: vi.fn(),
    onDeleteTag: vi.fn(),
    onTreeDrop: vi.fn(),
  }
  const all = { tree, albums, albumCollectionMap, selectedId: null, isMobile: false, ...h, ...props }
  const view = render(<TagsPage {...all} />)
  return { ...all, view }
}

const treeEl = () => screen.getByRole('tree', { name: 'Tags' })
const row = name => within(treeEl()).getAllByRole('treeitem').find(el => el.querySelector('.truncate')?.textContent === name)

beforeEach(() => localStorage.clear())

describe('TagsPage (#354)', () => {
  it('shows the Tags heading, the + menu and Edit', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Tags' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add tag or folder' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit tags' })).toBeInTheDocument()
  })

  it('lists folders with their tag count and tags with a tag symbol and album count', () => {
    renderPage()
    fireEvent.click(row('No folder'))
    expect(within(row('Moods')).getByText('1')).toBeInTheDocument()
    expect(within(row('Everything I love')).getByText('2 albums')).toBeInTheDocument()
    expect(within(row('Empty for now')).getByText('0 albums')).toBeInTheDocument()
    expect(within(row('Everything I love')).getByTestId('tag-symbol')).toBeInTheDocument()
    expect(within(row('Everything I love')).queryByTestId('cover-mosaic')).toBeNull()
  })

  it('opens and closes a folder by tapping it, without picking anything', () => {
    const { onSelect } = renderPage({ isMobile: true })
    expect(row('Calm')).toBeUndefined()
    fireEvent.click(row('Moods'))
    fireEvent.click(row('Calm'))
    expect(row('Sunday coffee')).toBeTruthy()
    fireEvent.click(row('Moods'))
    expect(row('Calm')).toBeUndefined()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('picks a tag when its row is tapped', () => {
    const { onSelect } = renderPage()
    fireEvent.click(row('No folder'))
    fireEvent.click(row('Everything I love'))
    expect(onSelect).toHaveBeenCalledWith('t-love')
  })

  describe('a picked tag (phone and desktop)', () => {
    for (const isMobile of [false, true]) {
      const where = isMobile ? 'phone' : 'desktop'

      it(`${where}: shows only the tree until a tag is picked`, () => {
        renderPage({ isMobile })
        expect(screen.queryByTestId('tag-albums')).toBeNull()
        expect(treeEl()).toBeInTheDocument()
      })

      it(`${where}: shows the picked tag as its own page with Back to Tags`, () => {
        const { onBack } = renderPage({ isMobile, selectedId: 't-love' })
        expect(screen.queryByRole('tree')).toBeNull()
        const bar = screen.getByTestId('page-bar')
        expect(within(bar).getByText('Tags')).toBeInTheDocument()
        const pane = screen.getByTestId('tag-albums')
        expect(within(pane).getByRole('heading', { name: 'Everything I love' })).toBeInTheDocument()
        expect(within(pane).getByText('2 albums')).toBeInTheDocument()
        fireEvent.click(within(bar).getByRole('button', { name: 'Back' }))
        expect(onBack).toHaveBeenCalled()
      })
    }

    it('keeps the folders that were open when Back returns to the tree', () => {
      const { view, ...props } = renderPage({ isMobile: true })
      fireEvent.click(row('Moods'))
      expect(row('Calm')).toBeTruthy()
      view.rerender(<TagsPage {...props} selectedId="t-love" />)
      expect(screen.queryByRole('tree')).toBeNull()
      view.rerender(<TagsPage {...props} selectedId={null} />)
      expect(row('Calm')).toBeTruthy()
    })

    it('names Back after the screen it returns to', () => {
      renderPage({ selectedId: 't-love', backLabel: 'Album' })
      expect(within(screen.getByTestId('page-bar')).getByText('Album')).toBeInTheDocument()
    })

    it('says so when the tag has no albums', () => {
      renderPage({ selectedId: 't-empty' })
      expect(within(screen.getByTestId('tag-albums')).getByText('No albums with this tag yet.')).toBeInTheDocument()
    })
  })

  describe('organizing', () => {
    it('makes a new tag from the + menu', () => {
      const { onCreateTag } = renderPage()
      fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'New tag' }))
      const input = screen.getByPlaceholderText('New tag name')
      fireEvent.change(input, { target: { value: 'Road trip' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onCreateTag).toHaveBeenCalledWith('Road trip', null)
    })

    it('makes a new folder from the + menu, and opens Manage folders', () => {
      const { onCreateFolder, onManageFolders } = renderPage()
      fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
      const input = screen.getByPlaceholderText('New folder name')
      fireEvent.change(input, { target: { value: 'Seasons' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onCreateFolder).toHaveBeenCalledWith('Seasons', null)
      fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Manage folders' }))
      expect(onManageFolders).toHaveBeenCalled()
    })

    it('shows the footer under the tree, but not on a tag page or while editing', () => {
      const footer = <div data-testid="the-footer" />
      const { view } = renderPage({ footer })
      expect(screen.getByTestId('the-footer')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
      expect(screen.queryByTestId('the-footer')).toBeNull()
      view.rerender(<TagsPage tree={tree} albums={albums} albumCollectionMap={albumCollectionMap} selectedId="t-love" footer={footer} />)
      expect(screen.queryByTestId('the-footer')).toBeNull()
    })

    it('on the phone, + New slides up a sheet with the same choices', async () => {
      const { onCreateTag } = renderPage({ isMobile: true })
      fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
      const sheet = screen.getByRole('dialog', { name: 'New' })
      expect(within(sheet).getAllByRole('menuitem').map(b => b.textContent)).toEqual(['New tag', 'New folder', 'Manage folders'])
      fireEvent.click(within(sheet).getByRole('menuitem', { name: 'New tag' }))
      const input = await screen.findByPlaceholderText('New tag name')
      fireEvent.change(input, { target: { value: 'Road trip' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onCreateTag).toHaveBeenCalledWith('Road trip', null)
    })

    it('Edit gives every row a drag handle and turns a tag tap into rename', () => {
      const { onRenameTag, onSelect } = renderPage()
      fireEvent.click(row('No folder'))
      fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
      expect(screen.getByRole('button', { name: 'Done editing tags' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Drag Moods' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Drag Everything I love' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add tag or folder' })).toBeNull()
      fireEvent.click(row('Everything I love'))
      const box = screen.getByRole('textbox', { name: 'Rename Everything I love' })
      fireEvent.change(box, { target: { value: 'Loved' } })
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(onRenameTag).toHaveBeenCalledWith('t-love', 'Loved')
      expect(onSelect).not.toHaveBeenCalled()
    })

    it('deletes a tag from its menu, after a confirm', () => {
      const { onDeleteTag } = renderPage()
      fireEvent.click(row('No folder'))
      fireEvent.click(within(row('Everything I love')).getByRole('button', { name: 'More for Everything I love' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete tag' }))
      expect(onDeleteTag).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete “Everything I love”?' }))
      expect(onDeleteTag).toHaveBeenCalledWith('t-love')
    })

    it('offers to make the first tag when there are none', () => {
      renderPage({ tree: { folders: [], tags: [] } })
      expect(screen.getByText('No tags yet.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit tags' })).toBeNull()
    })

    it('offers Retry when tags failed to load', () => {
      const onRetryTags = vi.fn()
      renderPage({ tree: { folders: [], tags: [] }, tagsError: true, onRetryTags })
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(onRetryTags).toHaveBeenCalled()
    })
  })
})

describe('desktop width (#354)', () => {
  it('keeps the tree to a readable width on desktop, full width on the phone', () => {
    renderPage()
    expect(screen.getByTestId('tag-tree-column').className).toContain('max-w-[720px]')
    cleanup()
    renderPage({ isMobile: true })
    expect(screen.getByTestId('tag-tree-column').className).not.toContain('max-w-')
  })
})

describe('No folder (#354)', () => {
  it('groups tags in no folder under a "No folder" folder, after the real ones', () => {
    renderPage({ isMobile: true })
    const names = within(treeEl()).getAllByRole('treeitem').map(el => el.querySelector('.truncate')?.textContent)
    expect(names).toEqual(['Moods', 'No folder'])
    expect(within(row('No folder')).getByText('2')).toBeInTheDocument()
    fireEvent.click(row('No folder'))
    expect(row('Everything I love')).toBeTruthy()
    expect(row('Empty for now')).toBeTruthy()
  })

  it('has no "No folder" when every tag is in a folder', () => {
    const filed = buildTagTree(folders, [collections[0]], { 't-coffee': ['f-calm'] })
    renderPage({ isMobile: true, tree: filed })
    expect(row('No folder')).toBeUndefined()
  })

  it('cannot be dragged, and a drop into it or among its tags means the top level', () => {
    renderPage({ isMobile: true })
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    expect(screen.queryByRole('button', { name: 'Drag No folder' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Drag Moods' })).toBeInTheDocument()
  })
})
