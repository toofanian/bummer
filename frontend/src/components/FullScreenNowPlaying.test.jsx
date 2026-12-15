// FullScreenNowPlaying.test.jsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FullScreenNowPlaying from './FullScreenNowPlaying'

describe('FullScreenNowPlaying', () => {
  const track = {
    name: 'Test Track',
    artists: ['Artist 1'],
    album: 'Test Album',
    progress_ms: 60000,
    duration_ms: 180000,
  }

  const defaultProps = {
    state: { is_playing: true, track, device: { name: 'iPhone' } },
    open: true,
    onClose: vi.fn(),
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onSetVolume: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
    albumSpotifyId: 'abc123',
    albumImageUrl: 'https://example.com/art.jpg',
    onFetchDevices: vi.fn().mockResolvedValue([]),
    onTransferPlayback: vi.fn(),
  }

  it('renders album art and track info when open', () => {
    render(<FullScreenNowPlaying {...defaultProps} />)
    expect(screen.getByText('Test Track')).toBeInTheDocument()
    expect(screen.getByText('Artist 1')).toBeInTheDocument()
    expect(screen.getByAltText('Album art')).toBeInTheDocument()
  })

  it('is hidden when not open', () => {
    render(<FullScreenNowPlaying {...defaultProps} open={false} />)
    const pane = screen.getByRole('dialog', { hidden: true })
    expect(pane).toHaveAttribute('aria-hidden', 'true')
  })

  it('calls onClose when dismiss button is clicked', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<FullScreenNowPlaying {...defaultProps} onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: /close/i }))
    expect(onClose).toHaveBeenCalled()
  })

  it('tapping the album art opens the album page', async () => {
    const onOpenAlbum = vi.fn()
    const album = { service_id: 'abc123', name: 'Test Album' }
    render(<FullScreenNowPlaying {...defaultProps} detailsAlbum={album} onOpenAlbum={onOpenAlbum} />)
    await userEvent.click(screen.getByRole('button', { name: 'Open album: Test Album' }))
    expect(onOpenAlbum).toHaveBeenCalledWith('abc123', album)
  })

  it('album art is not a button without an album to open', () => {
    render(<FullScreenNowPlaying {...defaultProps} />)
    expect(screen.queryByRole('button', { name: /Open album/ })).not.toBeInTheDocument()
  })

  it('tapping a track plays the album from that track (#264)', async () => {
    const onPlayTrack = vi.fn()
    const onFetchTracks = vi.fn().mockResolvedValue([
      { service_id: 't1', track_number: 1, name: 'First', duration: '3:00' },
      { service_id: 't2', track_number: 2, name: 'Second', duration: '4:00' },
    ])
    render(<FullScreenNowPlaying {...defaultProps} onFetchTracks={onFetchTracks} onPlayTrack={onPlayTrack} />)
    await userEvent.click(await screen.findByText('Second'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:t2', 'spotify:album:abc123')
  })

  it('tints a track row while pressed (#287)', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue([
      { service_id: 't1', track_number: 1, name: 'First', duration: '3:00' },
      { service_id: 't2', track_number: 2, name: 'Second', duration: '4:00' },
    ])
    render(<FullScreenNowPlaying {...defaultProps} onFetchTracks={onFetchTracks} />)
    expect((await screen.findByText('Second')).closest('.cursor-pointer').className).toContain('active:bg-selected')
  })

  it('renders playback controls', () => {
    render(<FullScreenNowPlaying {...defaultProps} />)
    expect(screen.getByRole('button', { name: /previous/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /pause/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument()
  })

  it('calls onSeek when the progress bar is tapped', () => {
    const onSeek = vi.fn()
    render(<FullScreenNowPlaying {...defaultProps} onSeek={onSeek} />)
    const slider = screen.getByRole('slider', { name: /track progress/i })
    Object.defineProperty(slider, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 342, top: 0, bottom: 10, right: 342 }),
    })
    fireEvent.pointerDown(slider, { clientX: 171, pointerId: 1 })
    // 171 / 342 = 50% of 180000ms = 90000
    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(90000)
  })
})

describe('device indicator', () => {
  const track = {
    name: 'Test Track',
    artists: ['Artist 1'],
    album: 'Test Album',
    progress_ms: 60000,
    duration_ms: 180000,
  }

  const defaultProps = {
    state: { is_playing: true, track, device: { name: 'iPhone' } },
    open: true,
    onClose: vi.fn(),
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onSetVolume: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]),
    onPlayTrack: vi.fn(),
    albumSpotifyId: 'abc123',
    albumImageUrl: 'https://example.com/art.jpg',
    onFetchDevices: vi.fn().mockResolvedValue([]),
    onTransferPlayback: vi.fn(),
  }

  it('shows "Listening on" banner when device is remote and onOpenDevicePicker provided', () => {
    render(
      <FullScreenNowPlaying
        {...defaultProps}
        state={{ ...defaultProps.state, device: { name: "Alex's iPhone", type: 'Smartphone' } }}
        onOpenDevicePicker={vi.fn()}
      />
    )
    expect(screen.getByText(/listening on/i)).toBeInTheDocument()
    expect(screen.getByText("Alex's iPhone")).toBeInTheDocument()
  })

  it('hides banner when device type is Computer', () => {
    render(
      <FullScreenNowPlaying
        {...defaultProps}
        state={{ ...defaultProps.state, device: { name: 'My Mac', type: 'Computer' } }}
        onOpenDevicePicker={vi.fn()}
      />
    )
    expect(screen.queryByText(/listening on/i)).not.toBeInTheDocument()
  })

  it('calls onOpenDevicePicker when banner tapped', async () => {
    const user = userEvent.setup()
    const onOpenDevicePicker = vi.fn()
    render(
      <FullScreenNowPlaying
        {...defaultProps}
        state={{ ...defaultProps.state, device: { name: "Alex's iPhone", type: 'Smartphone' } }}
        onOpenDevicePicker={onOpenDevicePicker}
      />
    )
    await user.click(screen.getByText(/listening on/i))
    expect(onOpenDevicePicker).toHaveBeenCalledTimes(1)
  })
})

