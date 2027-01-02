// FullScreenNowPlaying.test.jsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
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
  }

  // Playing views attribute Spotify and link back (#511).
  it('links the playing album on Spotify with the Spotify logo', () => {
    render(<FullScreenNowPlaying {...defaultProps} />)
    const link = screen.getByRole('link', { name: 'Listen on Spotify' })
    expect(link).toHaveAttribute('href', 'https://open.spotify.com/album/abc123')
  })

  it('has no Spotify link when nothing is playing', () => {
    render(<FullScreenNowPlaying {...defaultProps} state={{ is_playing: false, track: null, device: null }} albumSpotifyId={null} />)
    expect(screen.queryByRole('link', { name: 'Listen on Spotify' })).toBeNull()
  })

  it('renders album art and track info when open', () => {
    render(<FullScreenNowPlaying {...defaultProps} />)
    // Album as the title, "track · artist" under it.
    expect(screen.getByRole('heading', { name: 'Test Album' })).toBeInTheDocument()
    expect(within(screen.getByTestId('now-playing-scroll')).getByText('Test Track')).toBeInTheDocument()
    expect(within(screen.getByTestId('now-playing-scroll')).getByText('Artist 1')).toBeInTheDocument()
    expect(screen.getByAltText('Album art')).toBeInTheDocument()
  })

  it('shows the full-size cover, not a list-sized one (fuzzy art)', () => {
    const HASH = '6c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
    render(<FullScreenNowPlaying {...defaultProps} albumImageUrl={`https://i.scdn.co/image/ab67616d00001e02${HASH}`} />)
    expect(screen.getByAltText('Album art')).toHaveAttribute('src', `https://i.scdn.co/image/ab67616d0000b273${HASH}`)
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

})

describe('polish (#324)', () => {
  const track = { name: 'Second', artists: ['Artist 1'], progress_ms: 60000, duration_ms: 180000 }
  const props = {
    state: { is_playing: true, track, device: { name: 'TV', type: 'TV' } },
    open: true,
    onClose: vi.fn(),
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onSetVolume: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([
      { service_id: 't1', track_number: 1, name: 'First', duration: '3:00' },
      { service_id: 't2', track_number: 2, name: 'Second', duration: '4:00' },
    ]),
    onPlayTrack: vi.fn(),
    albumSpotifyId: 'abc123',
    albumImageUrl: 'https://example.com/art.jpg',
    onOpenDevicePicker: vi.fn(),
  }
  const box = el => Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left: 0, width: 200, top: 0, bottom: 10, right: 200 }),
  })

  it('volume slider looks different from the progress slider (#569)', () => {
    render(<FullScreenNowPlaying {...props} onSeek={vi.fn()} />)
    const volume = screen.getByRole('slider', { name: 'Volume' })
    const progress = screen.getByRole('slider', { name: 'Track progress' })
    expect(volume.querySelector('.bg-accent')).toBeNull()
    expect(volume.querySelector('.bg-text')).not.toBeNull()
    expect(progress.querySelector('.bg-accent')).not.toBeNull()
  })

  it('has no browser-default range input', () => {
    const { container } = render(<FullScreenNowPlaying {...props} />)
    expect(container.querySelector('input[type="range"]')).toBeNull()
  })

  it('dragging the volume knob sets the volume', () => {
    vi.useFakeTimers()
    const onSetVolume = vi.fn()
    render(<FullScreenNowPlaying {...props} onSetVolume={onSetVolume} />)
    const slider = screen.getByRole('slider', { name: 'Volume' })
    box(slider)
    // Volume starts at 50: the knob sits at x=100 of 200.
    fireEvent.pointerDown(slider, { clientX: 104, pointerId: 1 })
    fireEvent.pointerMove(slider, { clientX: 154, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '75')
    fireEvent.pointerUp(slider, { clientX: 154, pointerId: 1 })
    vi.advanceTimersByTime(400)
    expect(onSetVolume).toHaveBeenCalledWith(75)
    vi.useRealTimers()
  })

  it('tapping the volume track away from the knob does nothing (#417)', () => {
    vi.useFakeTimers()
    const onSetVolume = vi.fn()
    render(<FullScreenNowPlaying {...props} onSetVolume={onSetVolume} />)
    const slider = screen.getByRole('slider', { name: 'Volume' })
    box(slider)
    fireEvent.pointerDown(slider, { clientX: 190, pointerId: 1 })
    fireEvent.pointerMove(slider, { clientX: 195, pointerId: 1 })
    fireEvent.pointerUp(slider, { clientX: 195, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    vi.advanceTimersByTime(400)
    expect(onSetVolume).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('tapping the progress bar away from the knob does not seek (#417)', () => {
    const onSeek = vi.fn()
    render(<FullScreenNowPlaying {...props} onSeek={onSeek} />)
    const slider = screen.getByRole('slider', { name: 'Track progress' })
    box(slider)
    // 60s of 180s: the knob sits at x≈67 of 200.
    fireEvent.pointerDown(slider, { clientX: 150, pointerId: 1 })
    fireEvent.pointerUp(slider, { clientX: 150, pointerId: 1 })
    expect(onSeek).not.toHaveBeenCalled()
  })

  it('dragging the progress knob seeks once, on release (#417)', () => {
    const onSeek = vi.fn()
    render(<FullScreenNowPlaying {...props} onSeek={onSeek} />)
    const slider = screen.getByRole('slider', { name: 'Track progress' })
    box(slider)
    fireEvent.pointerDown(slider, { clientX: 70, pointerId: 1 })
    // The knob follows the finger from where it was grabbed: +100px = +90s.
    fireEvent.pointerMove(slider, { clientX: 120, pointerId: 1 })
    fireEvent.pointerMove(slider, { clientX: 170, pointerId: 1 })
    expect(onSeek).not.toHaveBeenCalled()
    expect(slider).toHaveAttribute('aria-valuenow', '150000')
    fireEvent.pointerUp(slider, { clientX: 170, pointerId: 1 })
    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(150000)
  })

  it('arrow keys step the volume', () => {
    render(<FullScreenNowPlaying {...props} />)
    const slider = screen.getByRole('slider', { name: 'Volume' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuenow', '55')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(slider).toHaveAttribute('aria-valuenow', '45')
  })

  it('arrow keys seek by 5 seconds', () => {
    const onSeek = vi.fn()
    render(<FullScreenNowPlaying {...props} onSeek={onSeek} />)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track progress' }), { key: 'ArrowRight' })
    expect(onSeek).toHaveBeenCalledWith(65000)
  })

  it('shows the time left as a countdown', () => {
    render(<FullScreenNowPlaying {...props} />)
    expect(screen.getByText('1:00')).toBeInTheDocument()
    expect(screen.getByText('-2:00')).toBeInTheDocument()
  })

  it('sets the track title in the display font', () => {
    render(<FullScreenNowPlaying {...props} />)
    const title = screen.getByRole('heading', { name: 'Second' })
    expect(title.className).toMatch(/font-display/)
    expect(title.className).toMatch(/normal-case/)
  })

  it('marks the playing track in the list', async () => {
    render(<FullScreenNowPlaying {...props} />)
    const rows = await screen.findAllByRole('button', { name: /^Play / })
    expect(rows[1]).toHaveAttribute('aria-current', 'true')
    expect(rows[1].className).toMatch(/text-accent/)
    expect(rows[0]).not.toHaveAttribute('aria-current')
  })

  function scrollPast(controlsBottom) {
    const scroller = screen.getByTestId('now-playing-scroll')
    Object.defineProperty(scroller, 'getBoundingClientRect', { configurable: true, value: () => ({ top: 56, bottom: 900, left: 0, right: 400, width: 400, height: 844 }) })
    Object.defineProperty(screen.getByTestId('now-playing-controls'), 'getBoundingClientRect', { configurable: true, value: () => ({ top: controlsBottom - 72, bottom: controlsBottom, left: 0, right: 400, width: 400, height: 72 }) })
    fireEvent.scroll(scroller)
  }

  it('shows a compact player at the top once the controls scroll out of view', () => {
    const onPause = vi.fn()
    render(<FullScreenNowPlaying {...props} onPause={onPause} />)
    const bar = screen.getByTestId('now-playing-compact')
    expect(bar).toHaveAttribute('aria-hidden', 'true')
    scrollPast(400)
    expect(bar).toHaveAttribute('aria-hidden', 'true')
    scrollPast(40)
    expect(bar).not.toHaveAttribute('aria-hidden')
    expect(within(bar).getByText('Second')).toBeInTheDocument()
    expect(within(bar).getByText('Artist 1')).toBeInTheDocument()
    fireEvent.click(within(bar).getByRole('button', { name: 'Pause' }))
    expect(onPause).toHaveBeenCalledTimes(1)
    scrollPast(300)
    expect(bar).toHaveAttribute('aria-hidden', 'true')
  })

  it('centres the compact player in the space above its progress line (#414)', () => {
    render(<FullScreenNowPlaying {...props} />)
    const bar = screen.getByTestId('now-playing-compact')
    expect(bar).toHaveClass('top-0', 'bottom-0.5')
    expect(bar).not.toHaveClass('inset-y-0')
  })

  it('the compact player matches the docked mini player', () => {
    const onOpenDevicePicker = vi.fn()
    render(<FullScreenNowPlaying {...props} onOpenDevicePicker={onOpenDevicePicker} />)
    scrollPast(40)
    const bar = screen.getByTestId('now-playing-compact')
    const play = within(bar).getByRole('button', { name: 'Pause' })
    expect(play.className).toMatch(/\bw-9 h-9\b/)
    expect(play.querySelector('svg').getAttribute('width')).toBe('18')
    expect(play.querySelector('svg').getAttribute('viewBox')).toBe('0 0 16 16')
    expect(bar.querySelector('img').className).toMatch(/\bw-10 h-10 rounded\b/)
    fireEvent.click(within(bar).getByRole('button', { name: 'Select playback device' }))
    expect(onOpenDevicePicker).toHaveBeenCalledTimes(1)
  })

  it('the compact player stays out of the tab order while hidden', () => {
    render(<FullScreenNowPlaying {...props} />)
    expect(screen.getByTestId('now-playing-compact')).toHaveAttribute('inert')
    scrollPast(40)
    expect(screen.getByTestId('now-playing-compact')).not.toHaveAttribute('inert')
  })

  it('swiping down closes it', () => {
    const onClose = vi.fn()
    let now = 0
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    render(<FullScreenNowPlaying {...props} onClose={onClose} />)
    const target = screen.getByRole('heading', { name: 'Second' })
    const t = y => ({ touches: [{ clientX: 100, clientY: y }], changedTouches: [{ clientX: 100, clientY: y }] })
    fireEvent.touchStart(target, t(100))
    now = 200; fireEvent.touchMove(target, t(200))
    expect(screen.getByRole('dialog').style.transform).toBe('translateY(100px)')
    now = 400; fireEvent.touchMove(target, t(300))
    fireEvent.touchEnd(target, t(300))
    expect(onClose).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})

describe('FullScreenNowPlaying cover swipe and rise (#344)', () => {
  const track = { name: 'Test Track', artists: ['Artist 1'], progress_ms: 0, duration_ms: 180000 }
  const base = {
    state: { is_playing: true, track, device: null },
    open: true,
    onClose: vi.fn(), onPlay: vi.fn(), onPause: vi.fn(), onSetVolume: vi.fn(),
    onFetchTracks: vi.fn().mockResolvedValue([]), onPlayTrack: vi.fn(),
    albumSpotifyId: 'abc', albumImageUrl: 'https://example.com/art.jpg',
  }
  const t = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })

  it('swiping the cover left skips to the next track, right to the previous', () => {
    let now = 0
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    const onNext = vi.fn(); const onPrevious = vi.fn(); const onOpenAlbum = vi.fn()
    render(<FullScreenNowPlaying {...base} onNext={onNext} onPrevious={onPrevious}
      detailsAlbum={{ service_id: 'abc', name: 'Album' }} onOpenAlbum={onOpenAlbum} />)
    const cover = screen.getByTestId('now-playing-cover')
    fireEvent.touchStart(cover, t(300, 100)); now = 50; fireEvent.touchMove(cover, t(200, 100)); fireEvent.touchEnd(cover, t(200, 100))
    fireEvent.click(screen.getByRole('button', { name: 'Open album: Album' }))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onOpenAlbum).not.toHaveBeenCalled()
    now = 1000; fireEvent.touchStart(cover, t(100, 100)); now = 1050; fireEvent.touchMove(cover, t(200, 100)); fireEvent.touchEnd(cover, t(200, 100))
    expect(onPrevious).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('the area that catches swipes never turns or shrinks, so a second swipe during a spin lands (#413)', () => {
    let now = 0
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    const onNext = vi.fn()
    render(<FullScreenNowPlaying {...base} onNext={onNext} onPrevious={vi.fn()} />)
    const cover = screen.getByTestId('now-playing-cover')
    const area = screen.getByTestId('now-playing-cover-swipe')
    expect(area).toContainElement(cover)
    fireEvent.touchStart(area, t(300, 100)); now = 50; fireEvent.touchMove(area, t(200, 100)); fireEvent.touchEnd(area, t(200, 100))
    expect(cover.style.transform).toMatch(/rotate/)
    expect(area.style.transform).toBe('')
    now = 300; fireEvent.touchStart(area, t(300, 100)); now = 350; fireEvent.touchMove(area, t(200, 100)); fireEvent.touchEnd(area, t(200, 100))
    expect(onNext).toHaveBeenCalledTimes(2)
    spy.mockRestore()
  })

  it('tapping Next or Previous spins the cover too, and skips once', async () => {
    const calls = []
    HTMLElement.prototype.animate = function (keyframes) {
      calls.push({ el: this, keyframes })
      return { cancel() {}, set onfinish(fn) { fn?.() } }
    }
    const onNext = vi.fn(); const onPrevious = vi.fn()
    render(<FullScreenNowPlaying {...base} onNext={onNext} onPrevious={onPrevious} />)
    const cover = screen.getByTestId('now-playing-cover')
    fireEvent.click(screen.getByRole('button', { name: 'Next track' }))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(calls.at(-1).el).toBe(cover)
    expect(calls.at(-1).keyframes.at(-1).transform).toBe('rotate(360deg) scale(1)')
    fireEvent.click(screen.getByRole('button', { name: 'Previous track' }))
    expect(onPrevious).toHaveBeenCalledTimes(1)
    // Tapped during the Next spin, it turns a full turn back from there (#413).
    expect(calls.at(-1).keyframes.at(-1).transform).toBe('rotate(0deg) scale(1)')
    delete HTMLElement.prototype.animate
  })

  it('peek moves the closed sheet to a given top, and clearing it hands back to the open state', () => {
    const sheetRef = { current: null }
    render(<FullScreenNowPlaying {...base} open={false} onNext={vi.fn()} onPrevious={vi.fn()} sheetRef={sheetRef} />)
    const pane = screen.getByRole('dialog', { hidden: true })
    sheetRef.current.peek(500)
    expect(pane.style.translate).toBe('0 500px')
    expect(pane.style.transition).toBe('none')
    sheetRef.current.peek(null)
    expect(pane.style.translate).toBe('')
    expect(pane.style.transition).toBe('')
  })
})

describe('compact top bar long names (#344)', () => {
  it('the compact bar\'s track name sits in a marquee, like the mini player', () => {
    render(<FullScreenNowPlaying
      state={{ is_playing: true, track: { name: 'Little Red Corvette - 2019 Remaster', artists: ['Prince'], progress_ms: 0, duration_ms: 1000 }, device: null }}
      open onClose={vi.fn()} onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()}
      onSetVolume={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} onPlayTrack={vi.fn()} albumSpotifyId="a" albumImageUrl={null} />)
    const name = within(screen.getByTestId('now-playing-compact')).getByText('Little Red Corvette - 2019 Remaster')
    expect(name.closest('[data-marquee-box]')).not.toBeNull()
  })
})

describe('Now Playing background', () => {
  it('uses the same grey as the mini player bar, not the page black', () => {
    render(<FullScreenNowPlaying state={{ is_playing: false, track: null, device: null }} open onClose={vi.fn()}
      onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} onSetVolume={vi.fn()}
      onFetchTracks={vi.fn()} onPlayTrack={vi.fn()} />)
    const pane = screen.getByRole('dialog')
    expect(pane).toHaveClass('bg-bar')
    expect(pane).not.toHaveClass('bg-bg')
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
  }

  it('shows "Listening on" banner when device is remote and onOpenDevicePicker provided', () => {
    render(
      <FullScreenNowPlaying
        {...defaultProps}
        state={{ ...defaultProps.state, device: { name: "Alex's iPhone", type: 'Smartphone' } }}
        onOpenDevicePicker={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: "Listening on Alex's iPhone" })).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: /listening on/i })).not.toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: /listening on/i }))
    expect(onOpenDevicePicker).toHaveBeenCalledTimes(1)
  })
})

