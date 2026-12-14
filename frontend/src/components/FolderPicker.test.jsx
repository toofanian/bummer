import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FolderPicker from './FolderPicker'
import { useIsMobile } from '../hooks/useIsMobile'

vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: vi.fn(() => false) }))

const TAGS = [
  { id: 'rock', name: 'Rock', parent_tag_id: null, position: 0 },
  { id: 'fav', name: 'Favorites', parent_tag_id: null, position: 1 },
  { id: '90s', name: '90s', parent_tag_id: 'rock', position: 0 },
]

function renderPicker(overrides = {}) {
  const props = {
    allFolders: TAGS,
    selectedIds: ['fav'],
    onChange: vi.fn(),
    onCreateFolder: vi.fn().mockResolvedValue({ id: 'new', name: 'Live' }),
    onClose: vi.fn(),
    ...overrides,
  }
  render(<FolderPicker {...props} />)
  return props
}

const row = (name) => screen.getByRole('button', { name: new RegExp(`^${name}( \\(in folder\\))?$`) })

describe('FolderPicker', () => {
  it('is a dialog titled "Add to Folder" listing root folders with a check on current ones', () => {
    renderPicker()
    const dialog = screen.getByRole('dialog', { name: 'Add to Folder' })
    expect(within(dialog).getByRole('button', { name: 'Rock' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(dialog).getByRole('button', { name: 'Favorites (in folder)' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).queryByRole('button', { name: /^90s/ })).not.toBeInTheDocument()
  })

  it('tapping a folder adds the collection to it', async () => {
    const p = renderPicker()
    await userEvent.click(row('Rock'))
    expect(p.onChange).toHaveBeenCalledWith(['fav', 'rock'])
  })

  it('tapping a checked folder removes the collection from it', async () => {
    const p = renderPicker()
    await userEvent.click(row('Favorites'))
    expect(p.onChange).toHaveBeenCalledWith([])
  })

  it('drills into a folder with subfolders and back out', async () => {
    renderPicker()
    await userEvent.click(screen.getByRole('button', { name: 'Open Rock' }))
    expect(row('90s')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Favorites/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(row('Favorites')).toBeInTheDocument()
  })

  it('New folder creates it in the current level and adds the collection', async () => {
    const p = renderPicker()
    await userEvent.click(screen.getByRole('button', { name: 'Open Rock' }))
    await userEvent.click(screen.getByRole('button', { name: 'New folder' }))
    await userEvent.type(screen.getByPlaceholderText('Folder name…'), 'Live{Enter}')
    expect(p.onCreateFolder).toHaveBeenCalledWith('Live', 'rock')
    await vi.waitFor(() => expect(p.onChange).toHaveBeenCalledWith(['fav', 'new']))
  })

  it('search filters across all levels and shows each folder path', async () => {
    renderPicker()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search folders' }), '90')
    const hit = row('90s')
    expect(hit).toBeInTheDocument()
    expect(within(hit).getByText('Rock')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Favorites/ })).not.toBeInTheDocument()
  })

  it('search with no match offers to create a folder with that name', async () => {
    const p = renderPicker()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search folders' }), 'Jazz')
    await userEvent.click(screen.getByRole('button', { name: 'Create folder "Jazz"' }))
    expect(p.onCreateFolder).toHaveBeenCalledWith('Jazz', null)
  })

  it('Done closes', async () => {
    const p = renderPicker()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(p.onClose).toHaveBeenCalled()
  })

  it('Escape closes', async () => {
    const p = renderPicker()
    await userEvent.keyboard('{Escape}')
    expect(p.onClose).toHaveBeenCalled()
  })

  it('backdrop click closes', async () => {
    const p = renderPicker()
    await userEvent.click(screen.getByTestId('folder-picker-backdrop'))
    expect(p.onClose).toHaveBeenCalled()
  })

  it('rows are at least 44px tall and the list contains its overscroll', () => {
    renderPicker()
    expect(row('Rock').className).toContain('min-h-[44px]')
    const list = screen.getByTestId('folder-picker-list')
    expect(list.className).toContain('overflow-y-auto')
    expect(list.className).toContain('overscroll-y-contain')
  })

  it('is a bottom sheet on phones', () => {
    useIsMobile.mockReturnValue(true)
    renderPicker()
    expect(screen.getByRole('dialog').className).toContain('bottom-0')
    useIsMobile.mockReturnValue(false)
  })

  it('hints when a subfolder of a row holds the collection', () => {
    renderPicker({ selectedIds: ['90s'] })
    expect(within(row('Rock')).getByText('1 inside')).toBeInTheDocument()
  })

  it('title is not forced to uppercase by the global heading style', () => {
    renderPicker()
    expect(screen.getByRole('heading', { name: 'Add to Folder' }).className).toContain('normal-case')
  })
})
