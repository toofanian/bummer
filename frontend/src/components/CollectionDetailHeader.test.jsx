import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import CollectionDetailHeader from './CollectionDetailHeader'

describe('CollectionDetailHeader', () => {
  it('has a search box next to the album count when onSearchChange is given (#281)', async () => {
    const onSearchChange = vi.fn()
    render(
      <CollectionDetailHeader name="Late Night" albumCount={5} onBack={() => {}} onDescriptionChange={() => {}} search="" onSearchChange={onSearchChange} />
    )
    await userEvent.type(screen.getByRole('textbox', { name: 'Search…' }), 'q')
    expect(onSearchChange).toHaveBeenCalledWith('q')
  })

  it('has no search box without onSearchChange (#281)', () => {
    render(<CollectionDetailHeader name="Late Night" albumCount={5} onBack={() => {}} onDescriptionChange={() => {}} />)
    expect(screen.queryByRole('textbox', { name: 'Search…' })).not.toBeInTheDocument()
  })

  it('shows collection name and description', () => {
    render(
      <CollectionDetailHeader
        name="Late Night"
        description="low energy vibes"
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
      />
    )
    expect(screen.getByDisplayValue('Late Night')).toBeInTheDocument()
    expect(screen.getByDisplayValue('low energy vibes')).toBeInTheDocument()
  })

  it('shows empty placeholder when no description', () => {
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
      />
    )
    expect(screen.getByPlaceholderText(/add a description/i)).toBeInTheDocument()
  })

  it('calls onDescriptionChange on blur after editing', async () => {
    const onChange = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description=""
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={onChange}
      />
    )
    const input = screen.getByPlaceholderText(/add a description/i)
    await userEvent.type(input, 'chill beats')
    await userEvent.tab() // triggers blur
    expect(onChange).toHaveBeenCalledWith('chill beats')
  })

  it('shows album count', () => {
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
      />
    )
    expect(screen.getByText('5 albums')).toBeInTheDocument()
  })

  it('calls onBack when back button is clicked', async () => {
    const onBack = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={onBack}
        onDescriptionChange={() => {}}
      />
    )
    await userEvent.click(screen.getByText(/back/i))
    expect(onBack).toHaveBeenCalled()
  })

  it('does not show play button', () => {
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
      />
    )
    expect(screen.queryByRole('button', { name: /play collection/i })).not.toBeInTheDocument()
  })

  it('allows editing collection name inline', async () => {
    const onRename = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
        onRename={onRename}
      />
    )
    const input = screen.getByDisplayValue('Late Night')
    await userEvent.clear(input)
    await userEvent.type(input, 'Early Morning')
    await userEvent.tab()
    expect(onRename).toHaveBeenCalledWith('Early Morning')
  })

  it('does not call onRename when name is unchanged', async () => {
    const onRename = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
        onRename={onRename}
      />
    )
    screen.getByDisplayValue('Late Night')
    await userEvent.tab()
    expect(onRename).not.toHaveBeenCalled()
  })

  it('does not call onRename when name is empty', async () => {
    const onRename = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
        onRename={onRename}
      />
    )
    const input = screen.getByDisplayValue('Late Night')
    await userEvent.clear(input)
    await userEvent.tab()
    expect(onRename).not.toHaveBeenCalled()
  })

  const FOLDER_TAGS = [
    { id: 'rock', name: 'Rock', parent_tag_id: null, position: 0 },
    { id: '90s', name: '90s', parent_tag_id: 'rock', position: 0 },
    { id: 'fav', name: 'Favorites', parent_tag_id: null, position: 1 },
  ]
  const renderWithFolders = (overrides = {}) => {
    const props = {
      name: 'Late Night',
      description: null,
      albumCount: 5,
      onBack: () => {},
      onDescriptionChange: () => {},
      allFolders: FOLDER_TAGS,
      selectedFolderIds: ['90s', 'fav'],
      onFoldersChange: vi.fn(),
      onCreateFolder: vi.fn().mockResolvedValue(null),
      ...overrides,
    }
    render(<CollectionDetailHeader {...props} />)
    return props
  }

  it('shows the folders the collection is in as a compact path line', () => {
    renderWithFolders()
    const line = screen.getByTestId('collection-folder-picker')
    expect(line.textContent).toContain('In:')
    expect(line.textContent).toContain('Rock › 90s')
    expect(line.textContent).toContain('Favorites')
  })

  it('says when the collection is not in any folder', () => {
    renderWithFolders({ selectedFolderIds: [] })
    expect(screen.getByTestId('collection-folder-picker').textContent).toContain('Not in a folder')
  })

  it('has no always-visible inline tag input', () => {
    renderWithFolders()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/add a tag/i)).not.toBeInTheDocument()
  })

  it('Folders button opens the folder picker; toggling calls onFoldersChange; Done closes', async () => {
    const p = renderWithFolders()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add to folder' }))
    const dialog = screen.getByRole('dialog', { name: 'Add to Folder' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Favorites (in folder)' }))
    expect(p.onFoldersChange).toHaveBeenCalledWith(['90s'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not render the tag picker when tag props are absent', () => {
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
      />
    )
    expect(screen.queryByTestId('collection-folder-picker')).not.toBeInTheDocument()
  })

  it('submits name on Enter key', async () => {
    const onRename = vi.fn()
    render(
      <CollectionDetailHeader
        name="Late Night"
        description={null}
        albumCount={5}
        onBack={() => {}}
        onDescriptionChange={() => {}}
        onRename={onRename}
      />
    )
    const input = screen.getByDisplayValue('Late Night')
    await userEvent.clear(input)
    await userEvent.type(input, 'Sunrise{Enter}')
    expect(onRename).toHaveBeenCalledWith('Sunrise')
  })
})
