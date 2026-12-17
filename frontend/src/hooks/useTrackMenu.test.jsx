import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react'
import { useTrackMenu } from './useTrackMenu'

const tracks = [
  { service_id: 't1', track_number: 1, name: 'Opener', duration: '3:01', artists: ['Joni Mitchell'] },
  { service_id: 't2', track_number: 2, name: 'Duet', duration: '4:10', artists: ['Joni Mitchell', 'James Taylor', 'Guest Nobody'] },
]

function List(props) {
  const { press, menu } = useTrackMenu({ tracks, ...props })
  return (
    <>
      <ol {...press}>
        {tracks.map((t, i) => (
          <li key={t.service_id} data-track-index={i} onClick={() => props.onTap?.(t)}><span>{t.name}</span></li>
        ))}
      </ol>
      {menu}
    </>
  )
}

function longPress(el) {
  vi.useFakeTimers()
  fireEvent.pointerDown(el, { pointerType: 'touch', button: 0, clientX: 5, clientY: 5 })
  act(() => { vi.advanceTimersByTime(600) })
  fireEvent.pointerUp(el)
  fireEvent.click(el)
  vi.useRealTimers()
}

describe('useTrackMenu (#348)', () => {
  afterEach(() => { vi.useRealTimers() })

  it('opens a menu for the pressed row, without playing it', () => {
    const onTap = vi.fn()
    render(<List onPlay={vi.fn()} onArtist={vi.fn()} onTap={onTap} />)
    longPress(screen.getByText('Opener'))
    const menu = screen.getByRole('menu', { name: 'Opener' })
    expect(within(menu).getAllByRole('menuitem').map(b => b.textContent)).toEqual(['Play from here', 'Go to artist'])
    expect(onTap).not.toHaveBeenCalled()
  })

  it('plays from that track', async () => {
    const onPlay = vi.fn()
    render(<List onPlay={onPlay} onArtist={vi.fn()} />)
    longPress(screen.getByText('Duet'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Play from here' }))
    expect(onPlay).toHaveBeenCalledWith(tracks[1])
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
  })

  it('offers only artists that have a page in the library', () => {
    const onArtist = vi.fn()
    render(<List onPlay={vi.fn()} onArtist={onArtist} isLibraryArtist={n => n !== 'Guest Nobody'} />)
    longPress(screen.getByText('Duet'))
    const menu = screen.getByRole('menu', { name: 'Duet' })
    expect(within(menu).getAllByRole('menuitem').map(b => b.textContent)).toEqual(['Play from here', 'Go to Joni Mitchell', 'Go to James Taylor'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Go to James Taylor' }))
    expect(onArtist).toHaveBeenCalledWith('James Taylor')
  })

  it('does nothing without a play handler', () => {
    render(<List />)
    longPress(screen.getByText('Opener'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
