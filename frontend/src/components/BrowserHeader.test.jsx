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
  it('at root shows no top bar: no "Collections" title, breadcrumb or back button', () => {
    renderHeader()
    expect(screen.queryByRole('heading', { name: 'Collections' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('collections-top-bar')).not.toBeInTheDocument()
  })

  it('floats the view toggle and + button over the content, at root and in folders', () => {
    for (const path of [[], PATH]) {
      const { unmount } = render(
        <BrowserHeader path={path} onNavigate={vi.fn()} viewMode="grid" onViewModeChange={vi.fn()}>
          <p>page content</p>
        </BrowserHeader>
      )
      const floats = screen.getByTestId('collections-floating-controls')
      expect(floats.className).toMatch(/\babsolute\b/)
      expect(floats).toContainElement(screen.getByRole('button', { name: 'Grid view' }))
      expect(floats).toContainElement(screen.getByRole('button', { name: 'New' }))
      // the floats sit in the same positioned box as the page content
      const box = floats.parentElement
      expect(box.className).toMatch(/\brelative\b/)
      expect(box).toContainElement(screen.getByText('page content'))
      // and never inside a top bar
      expect(screen.queryByTestId('collections-top-bar')?.contains(floats) ?? false).toBe(false)
      unmount()
    }
  })

  it('the + menu opens upward from the floating button', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(screen.getByRole('menu').className).toMatch(/\bbottom-full\b/)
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

  it('breadcrumb segments share one font size and line height so they line up', () => {
    renderHeader({ path: PATH })
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    const crumbs = [...nav.querySelectorAll('button, h1')]
    expect(crumbs).toHaveLength(3)
    for (const el of crumbs) {
      expect(el.className).toMatch(/\btext-sm\b/)
      expect(el.className).toMatch(/\bleading-5\b/)
      expect(el.className).not.toMatch(/\btext-base\b/)
    }
  })

  it('folder title is not forced to uppercase by the global h1 style', () => {
    renderHeader({ path: PATH })
    expect(screen.getByRole('heading', { name: '90s' }).className).toContain('normal-case')
  })
})
