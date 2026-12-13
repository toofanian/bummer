import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BrowserHeader from './BrowserHeader'

const PATH = [
  { id: 'rock', name: 'Rock', parent_tag_id: null },
  { id: '90s', name: '90s', parent_tag_id: 'rock' },
]

function renderHeader(overrides = {}) {
  const props = {
    path: [],
    onNavigate: vi.fn(),
    viewMode: 'grid',
    onViewModeChange: vi.fn(),
    onCreateCollection: vi.fn(),
    onCreateFolder: vi.fn(),
    onManageFolders: vi.fn(),
    ...overrides,
  }
  render(<BrowserHeader {...props} />)
  return props
}

describe('BrowserHeader', () => {
  it('at root shows "Collections" and no back button', () => {
    renderHeader()
    expect(screen.getByRole('heading', { name: 'Collections' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })

  it('renders a breadcrumb with every segment tappable', async () => {
    const props = renderHeader({ path: PATH })
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(nav.textContent).toMatch(/Collections.*Rock.*90s/)
    await userEvent.click(screen.getByRole('button', { name: 'Collections' }))
    expect(props.onNavigate).toHaveBeenLastCalledWith(null)
    await userEvent.click(screen.getByRole('button', { name: 'Rock' }))
    expect(props.onNavigate).toHaveBeenLastCalledWith('rock')
    // current folder is shown but marked as the current page
    expect(screen.getByText('90s')).toHaveAttribute('aria-current', 'page')
  })

  it('back goes to the parent folder', async () => {
    const props = renderHeader({ path: PATH })
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(props.onNavigate).toHaveBeenCalledWith('rock')
  })

  it('back from a root folder goes to root', async () => {
    const props = renderHeader({ path: PATH.slice(0, 1) })
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(props.onNavigate).toHaveBeenCalledWith(null)
  })

  it('includes the grid/list toggle', () => {
    renderHeader()
    expect(screen.getByRole('button', { name: 'Grid view' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List view' })).toBeInTheDocument()
  })

  it('+ menu creates a collection by name', async () => {
    const props = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New collection' }))
    await userEvent.type(screen.getByPlaceholderText('Collection name…'), '  Road trip  {Enter}')
    expect(props.onCreateCollection).toHaveBeenCalledWith('Road trip')
    expect(screen.queryByPlaceholderText('Collection name…')).not.toBeInTheDocument()
  })

  it('+ menu creates a folder by name', async () => {
    const props = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
    await userEvent.type(screen.getByPlaceholderText('Folder name…'), 'Jazz{Enter}')
    expect(props.onCreateFolder).toHaveBeenCalledWith('Jazz')
  })

  it('Escape cancels creation', async () => {
    const props = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
    await userEvent.type(screen.getByPlaceholderText('Folder name…'), 'Jazz{Escape}')
    expect(props.onCreateFolder).not.toHaveBeenCalled()
    expect(screen.queryByPlaceholderText('Folder name…')).not.toBeInTheDocument()
  })

  it('+ menu opens folder management', async () => {
    const props = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Manage folders' }))
    expect(props.onManageFolders).toHaveBeenCalled()
  })

  it('title is not forced to uppercase by the global h1 style', () => {
    renderHeader()
    expect(screen.getByRole('heading', { name: 'Collections' }).className).toContain('normal-case')
  })
})
