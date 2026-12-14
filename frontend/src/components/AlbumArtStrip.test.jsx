import { render, screen, fireEvent, act } from '@testing-library/react'
import AlbumArtStrip from './AlbumArtStrip'

const ALBUMS = [
  { service_id: 'a1', name: 'Album One', image_url: 'http://img/1.jpg' },
  { service_id: 'a2', name: 'Album Two', image_url: 'http://img/2.jpg' },
  { service_id: 'a3', name: 'Album Three', image_url: null },
]

describe('AlbumArtStrip', () => {
  it('renders an img for each album with an image_url', () => {
    render(<AlbumArtStrip albums={ALBUMS} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(2)
    expect(images[0]).toHaveAttribute('src', 'http://img/1.jpg')
    expect(images[1]).toHaveAttribute('src', 'http://img/2.jpg')
  })

  it('renders a placeholder div for albums without image_url', () => {
    render(<AlbumArtStrip albums={ALBUMS} />)
    const placeholders = document.querySelectorAll('[aria-hidden="true"]')
    expect(placeholders).toHaveLength(1)
  })

  it('renders nothing when albums is empty', () => {
    const { container } = render(<AlbumArtStrip albums={[]} />)
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  it('applies custom size to images', () => {
    render(<AlbumArtStrip albums={[ALBUMS[0]]} size={32} />)
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('width', '32')
    expect(img).toHaveAttribute('height', '32')
  })

  it('defaults to 40px size', () => {
    render(<AlbumArtStrip albums={[ALBUMS[0]]} />)
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('width', '40')
    expect(img).toHaveAttribute('height', '40')
  })

  it('container clips overflow', () => {
    const { container } = render(<AlbumArtStrip albums={ALBUMS} />)
    const wrapper = container.firstChild
    expect(wrapper.style.overflow).toBe('hidden')
  })

  it('albums render correctly inside container', () => {
    render(<AlbumArtStrip albums={ALBUMS} />)
    const images = screen.getAllByRole('img')
    expect(images).toHaveLength(2)
    expect(images[0]).toHaveAttribute('alt', 'Album One')
    expect(images[1]).toHaveAttribute('alt', 'Album Two')
    const placeholders = document.querySelectorAll('[aria-hidden="true"]')
    expect(placeholders).toHaveLength(1)
  })
})

describe('AlbumArtStrip — album details', () => {
  it('right-click on a cover opens that album\'s details', () => {
    const onShowDetails = vi.fn()
    render(<AlbumArtStrip albums={ALBUMS} onShowDetails={onShowDetails} />)
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    screen.getByAltText('Album Two').dispatchEvent(evt)
    expect(onShowDetails).toHaveBeenCalledWith('a2', ALBUMS[1])
    expect(evt.defaultPrevented).toBe(true)
  })

  it('long-press on a cover opens details and the row tap does not fire', () => {
    vi.useFakeTimers()
    const onShowDetails = vi.fn()
    const onRow = vi.fn()
    render(<div onClick={onRow}><AlbumArtStrip albums={ALBUMS} onShowDetails={onShowDetails} /></div>)
    const cover = screen.getByAltText('Album One')
    fireEvent.pointerDown(cover, { clientX: 0, clientY: 0 })
    act(() => { vi.advanceTimersByTime(600) })
    fireEvent.pointerUp(cover)
    fireEvent.click(cover)
    expect(onShowDetails).toHaveBeenCalledWith('a1', ALBUMS[0])
    expect(onRow).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('a plain tap on a cover still reaches the row', () => {
    const onRow = vi.fn()
    render(<div onClick={onRow}><AlbumArtStrip albums={ALBUMS} onShowDetails={vi.fn()} /></div>)
    fireEvent.click(screen.getByAltText('Album One'))
    expect(onRow).toHaveBeenCalled()
  })
})
