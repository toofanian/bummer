import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CollectionsPane from './CollectionsPane'
import { useIsMobile } from '../hooks/useIsMobile'
import { apiFetch } from '../api'

vi.mock('../api', () => ({
  apiFetch: vi.fn(() => Promise.resolve({
    json: () => Promise.resolve({ recently_added: [], recently_played: [] }),
  })),
}))

vi.mock('../hooks/useIsMobile', () => ({
  useIsMobile: vi.fn().mockReturnValue(false),
}))

const TAGS = [
  { id: 'rock', name: 'Rock', parent_tag_id: null, position: 1 },
  { id: 'jazz', name: 'Jazz', parent_tag_id: null, position: 0 },
  { id: '90s', name: '90s', parent_tag_id: 'rock', position: 0 },
]

const COLLECTIONS = [
  { id: 'c-untagged', name: 'Road trip', album_count: 5 },
  { id: 'c-rock', name: 'Rock classics', album_count: 12 },
  { id: 'c-90s', name: 'Grunge', album_count: 3 },
]

const MAP = { 'c-rock': ['rock'], 'c-90s': ['90s'] }

function props(overrides = {}) {
  return {
    collections: COLLECTIONS,
    onEnter: vi.fn(),
    onDelete: vi.fn(),
    onRename: vi.fn(),
    onReorder: vi.fn(),
    albumCollectionMap: {},
    collectionsForPicker: COLLECTIONS,
    session: { access_token: 't' },
    onBulkAdd: vi.fn(),
    onCreateCollection: vi.fn(),
    onCreateFolder: vi.fn(),
    tags: TAGS,
    selectedTagId: null,
    onSelectTag: vi.fn(),
    viewMode: 'grid',
    onViewModeChange: vi.fn(),
    onManageTags: vi.fn(),
    onOpenTagManager: vi.fn(),
    collectionTagsMap: MAP,
    ...overrides,
  }
}

function tileNames() {
  return [...document.querySelectorAll('[data-testid="folder-card"], [data-testid="collection-card"]')]
    .map(el => el.textContent)
}

describe.each([
  ['desktop', false],
  ['mobile', true],
])('CollectionsPane unified browser (%s)', (_label, mobile) => {
  beforeEach(() => useIsMobile.mockReturnValue(mobile))
  afterEach(() => useIsMobile.mockReturnValue(false))

  it('root shows root folders first, then collections without a folder', () => {
    render(<CollectionsPane {...props()} />)
    const names = tileNames()
    expect(names).toHaveLength(3)
    expect(names[0]).toContain('Jazz')
    expect(names[1]).toContain('Rock')
    expect(names[2]).toContain('Road trip')
    expect(screen.queryByText('Rock classics')).not.toBeInTheDocument()
  })

  it('tapping a folder drills into it', async () => {
    const p = props()
    render(<CollectionsPane {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'Open folder Rock' }))
    expect(p.onSelectTag).toHaveBeenCalledWith('rock')
  })

  it('inside a folder shows child folders + directly tagged collections and a breadcrumb', () => {
    render(<CollectionsPane {...props({ selectedTagId: 'rock' })} />)
    const names = tileNames()
    expect(names).toHaveLength(2)
    expect(names[0]).toContain('90s')
    expect(names[1]).toContain('Rock classics')
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toMatch(/Collections.*Rock/)
  })

  it('tapping a collection opens it', async () => {
    const p = props()
    render(<CollectionsPane {...p} />)
    await userEvent.click(screen.getByText('Road trip'))
    expect(p.onEnter).toHaveBeenCalledWith(COLLECTIONS[0])
  })

  it('list view shows folder rows before collection rows', () => {
    render(<CollectionsPane {...props({ viewMode: 'list', selectedTagId: 'rock' })} />)
    const rows = [...document.querySelectorAll('[data-testid="folder-list-row"], [data-testid="collection-list-row"]')]
    expect(rows.map(r => r.dataset.testid)).toEqual(['folder-list-row', 'collection-list-row'])
  })

  it('has no separate tag sidebar', () => {
    render(<CollectionsPane {...props()} />)
    expect(screen.queryByText('All')).not.toBeInTheDocument()
    expect(screen.queryByText('Manage tags')).not.toBeInTheDocument()
  })

  it('has exactly one contained vertical scroller', () => {
    const { container } = render(<CollectionsPane {...props()} />)
    const scrollers = container.querySelectorAll('.overflow-y-auto')
    expect(scrollers).toHaveLength(1)
    expect(scrollers[0].className).toContain('overscroll-y-contain')
    expect(scrollers[0].className).toContain('overflow-x-hidden')
  })

  it('+ New collection creates it in the current folder', async () => {
    const p = props({ selectedTagId: 'rock' })
    render(<CollectionsPane {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New collection' }))
    await userEvent.type(screen.getByPlaceholderText('Collection name…'), 'Live{Enter}')
    expect(p.onCreateCollection).toHaveBeenCalledWith('Live', 'rock')
  })

  it('+ New folder creates it in the current folder', async () => {
    const p = props()
    render(<CollectionsPane {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
    await userEvent.type(screen.getByPlaceholderText('Folder name…'), 'Ambient{Enter}')
    expect(p.onCreateFolder).toHaveBeenCalledWith('Ambient', null)
  })

  it('Manage folders opens the tag manager', async () => {
    const p = props()
    render(<CollectionsPane {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Manage folders' }))
    expect(p.onOpenTagManager).toHaveBeenCalled()
  })

  it('shows an empty message inside an empty folder', () => {
    render(<CollectionsPane {...props({ selectedTagId: 'jazz' })} />)
    expect(screen.getByText('This folder is empty')).toBeInTheDocument()
  })

  it('flat mode (search) lists every matching collection without folders', () => {
    render(<CollectionsPane {...props({ flat: true })} />)
    expect(screen.queryByRole('button', { name: /open folder/i })).not.toBeInTheDocument()
    expect(screen.getByText('Rock classics')).toBeInTheDocument()
    expect(screen.getByText('Grunge')).toBeInTheDocument()
  })

  it('renders mosaics from the app-level albumsByCollection cache without fetching', () => {
    render(<CollectionsPane {...props({
      albumsByCollection: { 'c-untagged': [{ service_id: 'x1', name: 'Cached Cover', image_url: 'http://img/x1.jpg' }] },
    })} />)
    expect(screen.getByAltText('Cached Cover')).toHaveAttribute('src', 'http://img/x1.jpg')
  })
})

describe('CollectionsPane recent-albums strip', () => {
  beforeEach(() => {
    apiFetch.mockImplementation(() => Promise.resolve({
      json: () => Promise.resolve({
        recently_added: [{ service_id: 'ra1', name: 'New Album', image_url: 'http://img/n.jpg' }],
        recently_played: [],
      }),
    }))
  })

  it('is shown on the root view', async () => {
    render(<CollectionsPane {...props()} />)
    expect(await screen.findByTestId('album-prompt-bar')).toBeInTheDocument()
  })

  it('is not shown inside a folder', async () => {
    render(<CollectionsPane {...props({ selectedTagId: 'rock' })} />)
    await new Promise(r => setTimeout(r, 0))
    expect(screen.queryByTestId('album-prompt-bar')).not.toBeInTheDocument()
  })

  it('sits outside the scroller so it stays visible', async () => {
    const { container } = render(<CollectionsPane {...props()} />)
    const bar = await screen.findByTestId('album-prompt-bar')
    expect(within(container.querySelector('.overflow-y-auto')).queryByTestId('album-prompt-bar')).toBeNull()
    expect(bar).toBeInTheDocument()
  })
})

describe('CollectionsPane — album details from the Added/Played strip', () => {
  it('forwards onShowDetails to the strip', async () => {
    apiFetch.mockImplementationOnce(() => Promise.resolve({
      json: () => Promise.resolve({
        recently_added: [{ service_id: 'ra1', name: 'New Album', image_url: 'https://example.com/n.jpg' }],
        recently_played: [],
      }),
    }))
    const onShowDetails = vi.fn()
    render(<CollectionsPane {...props({ onShowDetails })} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Album details: New Album' }))
    expect(onShowDetails).toHaveBeenCalledWith('ra1', expect.objectContaining({ name: 'New Album' }))
  })
})

describe('CollectionsPane — list view strip covers', () => {
  it('right-click on a collection row cover opens that album', () => {
    const onShowDetails = vi.fn()
    render(<CollectionsPane {...props({
      viewMode: 'list',
      onShowDetails,
      albumsByCollection: { 'c-untagged': [{ service_id: 'cv1', name: 'Cover Album', image_url: 'http://img/cv1.jpg' }] },
    })} />)
    screen.getByAltText('Cover Album').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    expect(onShowDetails).toHaveBeenCalledWith('cv1', expect.objectContaining({ name: 'Cover Album' }))
  })
})
