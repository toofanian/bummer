import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FolderCard from './FolderCard'
import { EMPTY_CELL_BG } from './CoverMosaic'

const FOLDER = { id: 'rock', name: 'Rock', itemCount: 3, covers: ['http://img/1.jpg', 'http://img/2.jpg'] }

describe('FolderCard', () => {
  it('shows the folder name and item count', () => {
    render(<FolderCard folder={FOLDER} onOpen={() => {}} />)
    expect(screen.getByText('Rock')).toBeInTheDocument()
    expect(screen.getByText('3 items')).toBeInTheDocument()
  })

  it('uses singular for one item', () => {
    render(<FolderCard folder={{ ...FOLDER, itemCount: 1 }} onOpen={() => {}} />)
    expect(screen.getByText('1 item')).toBeInTheDocument()
  })

  it('renders a mosaic of collection covers', () => {
    const { container } = render(<FolderCard folder={FOLDER} onOpen={() => {}} />)
    const imgs = container.querySelectorAll('img')
    expect([...imgs].map(i => i.getAttribute('src'))).toEqual(['http://img/1.jpg', 'http://img/2.jpg'])
  })

  it('uses the shared 2x2 mosaic with distinct empty cells', () => {
    const { container } = render(<FolderCard folder={FOLDER} onOpen={() => {}} />)
    const cells = container.querySelectorAll('[data-testid="cover-mosaic-cell"]')
    expect(cells).toHaveLength(4)
    expect(cells[2].className).toContain(EMPTY_CELL_BG)
    expect(cells[3].className).toContain(EMPTY_CELL_BG)
  })

  it('shows a single cover in the 2x2 mosaic too', () => {
    const { container } = render(<FolderCard folder={{ ...FOLDER, covers: ['http://img/1.jpg'] }} onOpen={() => {}} />)
    expect(container.querySelectorAll('[data-testid="cover-mosaic-cell"]')).toHaveLength(4)
  })

  it('falls back to a folder glyph when empty', () => {
    render(<FolderCard folder={{ ...FOLDER, covers: [], itemCount: 0 }} onOpen={() => {}} />)
    expect(screen.getByTestId('folder-card-empty')).toBeInTheDocument()
  })

  it('is distinguishable from a collection card (folder badge)', () => {
    render(<FolderCard folder={FOLDER} onOpen={() => {}} />)
    expect(screen.getByTestId('folder-card')).toBeInTheDocument()
    expect(screen.getByTestId('folder-badge')).toBeInTheDocument()
  })

  it('opens the folder on click', async () => {
    const onOpen = vi.fn()
    render(<FolderCard folder={FOLDER} onOpen={onOpen} />)
    await userEvent.click(screen.getByRole('button', { name: /open folder rock/i }))
    expect(onOpen).toHaveBeenCalledWith('rock')
  })
})
