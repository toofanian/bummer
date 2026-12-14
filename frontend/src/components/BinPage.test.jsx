import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import BinPage from './BinPage'

const BIN = {
  kind: 'genre',
  id: 'builtin:genre:jazz',
  name: 'Jazz',
  builtin: true,
  albums: [
    { service_id: 'a1', name: 'Blue Hour', artists: ['Abe'], image_url: 'http://img/1.jpg', release_date: '2001' },
    { service_id: 'a2', name: 'Night Train', artists: ['Ana', 'Bo'], image_url: null, release_date: '1999' },
    { service_id: 'a3', name: 'Zed Live', artists: ['The Zed Trio'], image_url: 'http://img/3.jpg', release_date: '2010' },
  ],
}

describe('BinPage', () => {
  it('shows the bin name, divider cards and every record, with no editing or sorting controls', () => {
    render(<BinPage bin={BIN} onBack={() => {}} onPlay={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Jazz' })).toBeInTheDocument()
    expect(screen.getAllByTestId('bin-divider').map(d => d.textContent)).toEqual(['A', 'Z'])
    const records = screen.getAllByTestId('bin-record')
    expect(records).toHaveLength(3)
    expect(within(records[1]).getByText('Night Train')).toBeInTheDocument()
    expect(within(records[1]).getByText('Ana, Bo')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('columnheader')).toBeNull()
    expect(screen.queryByLabelText('Drag to reorder')).toBeNull()
  })

  it('plays a record when tapped', async () => {
    const onPlay = vi.fn()
    render(<BinPage bin={BIN} onBack={() => {}} onPlay={onPlay} />)
    await userEvent.click(screen.getByRole('button', { name: 'Play Zed Live by The Zed Trio' }))
    expect(onPlay).toHaveBeenCalledWith('a3')
  })

  it('marks the playing record', () => {
    render(<BinPage bin={BIN} onBack={() => {}} onPlay={() => {}} playingId="a1" />)
    expect(screen.getAllByTestId('bin-record')[0].querySelector('.now-playing-art')).not.toBeNull()
  })

  it('back', async () => {
    const onBack = vi.fn()
    render(<BinPage bin={BIN} onBack={onBack} onPlay={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(onBack).toHaveBeenCalled()
  })

  it('decade bins divide by year', () => {
    render(<BinPage bin={{ ...BIN, kind: 'decade', name: '2000s' }} onBack={() => {}} onPlay={() => {}} />)
    expect(screen.getAllByTestId('bin-divider').map(d => d.textContent)).toEqual(['2001', '1999', '2010'])
  })
})
