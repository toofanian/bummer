import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FolderRow from './FolderRow'

const FOLDER = { id: 'rock', name: 'Rock', itemCount: 2, covers: ['http://img/1.jpg'] }

describe('FolderRow', () => {
  it('shows name and item count', () => {
    render(<FolderRow folder={FOLDER} onOpen={() => {}} />)
    expect(screen.getByText('Rock')).toBeInTheDocument()
    expect(screen.getByText('2 items')).toBeInTheDocument()
    expect(screen.getByTestId('folder-list-row')).toBeInTheDocument()
  })

  it('opens the folder on click', async () => {
    const onOpen = vi.fn()
    render(<FolderRow folder={FOLDER} onOpen={onOpen} />)
    await userEvent.click(screen.getByRole('button', { name: /open folder rock/i }))
    expect(onOpen).toHaveBeenCalledWith('rock')
  })
})
