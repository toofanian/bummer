import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MiniPlaybackBar from './MiniPlaybackBar'

describe('MiniPlaybackBar', () => {
  const track = { name: 'Test Track', artists: ['Artist 1'], album: 'Test Album' }

  // --- No track, no device: "Connect a device" state ---

  it('renders nothing when no track and no device and no onOpenDevicePicker', () => {
    const { container } = render(
      <MiniPlaybackBar state={{ is_playing: false, track: null, device: null }} onPlayPause={vi.fn()} onExpand={vi.fn()} />
    )
    expect(container.querySelector('[data-testid="mini-playback-bar"]')).toBeNull()
  })

  it('renders the bar with "Connect a device" when no track, no device, not playing, and onOpenDevicePicker provided', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: null, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={vi.fn()}
      />
    )
    expect(screen.getByTestId('mini-playback-bar')).toBeInTheDocument()
    expect(screen.getByText(/connect a device/i)).toBeInTheDocument()
  })

  it('the empty state reads as a quiet player, not italic placeholder text (#314)', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: null, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={vi.fn()}
      />
    )
    const bar = screen.getByTestId('mini-playback-bar')
    expect(screen.getByText('Not playing')).toBeInTheDocument()
    expect(bar.querySelector('.italic')).toBeNull()
    expect(bar.textContent).not.toContain('♪')
  })

  it('calls onOpenDevicePicker when "Connect a device" bar is clicked', async () => {
    const user = userEvent.setup()
    const onOpenDevicePicker = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: null, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={onOpenDevicePicker}
      />
    )
    await user.click(screen.getByTestId('mini-playback-bar'))
    expect(onOpenDevicePicker).toHaveBeenCalledTimes(1)
  })

  it('does not call onExpand when "Connect a device" bar is clicked', async () => {
    const user = userEvent.setup()
    const onExpand = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: null, device: null }}
        onPlayPause={vi.fn()}
        onExpand={onExpand}
        onOpenDevicePicker={vi.fn()}
      />
    )
    await user.click(screen.getByTestId('mini-playback-bar'))
    expect(onExpand).not.toHaveBeenCalled()
  })

  // --- Track present: normal playback state ---

  it('renders track name and artist when playing', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track }}
        albumImageUrl="https://example.com/art.jpg"
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    expect(screen.getByText('Test Track')).toBeInTheDocument()
    expect(screen.getByText('Artist 1')).toBeInTheDocument()
  })

  it('calls onPlayPause when play/pause button is clicked', async () => {
    const user = userEvent.setup()
    const onPlayPause = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track }}
        onPlayPause={onPlayPause}
        onExpand={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: /pause/i }))
    expect(onPlayPause).toHaveBeenCalled()
  })

  it('calls onExpand when bar area is clicked', async () => {
    const user = userEvent.setup()
    const onExpand = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track }}
        onPlayPause={vi.fn()}
        onExpand={onExpand}
      />
    )
    await user.click(screen.getByTestId('mini-playback-bar'))
    expect(onExpand).toHaveBeenCalled()
  })

  it('shows device indicator icon when device and onOpenDevicePicker are provided', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }}
        albumImageUrl="https://example.com/art.jpg"
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={vi.fn()}
      />
    )
    expect(screen.getByTestId('mini-device-indicator')).toBeInTheDocument()
  })

  it('draws the device icon at 22px so it reads at a glance (#371)', () => {
    for (const type of ['Computer', 'Smartphone', 'Speaker']) {
      const { unmount } = render(
        <MiniPlaybackBar
          state={{ is_playing: true, track, device: { name: 'Device', type } }}
          onPlayPause={vi.fn()}
          onExpand={vi.fn()}
          onOpenDevicePicker={vi.fn()}
        />
      )
      const svg = screen.getByTestId('mini-device-indicator').querySelector('svg')
      expect(svg.getAttribute('width')).toBe('22')
      expect(svg.getAttribute('height')).toBe('22')
      unmount()
    }
  })

  it('draws a smaller 30px play bubble so it does not dwarf the device icon (#371)', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={vi.fn()}
      />
    )
    const button = screen.getByRole('button', { name: 'Pause' })
    expect(button.className).toContain('w-[30px]')
    expect(button.className).toContain('h-[30px]')
    expect(button.className).toContain('tap-target')
    expect(button.querySelector('svg').getAttribute('width')).toBe('15')
  })

  it('does not show device indicator when onOpenDevicePicker is not provided', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    expect(screen.queryByTestId('mini-device-indicator')).toBeNull()
  })

  it('calls onOpenDevicePicker when device indicator is clicked', async () => {
    const user = userEvent.setup()
    const onOpenDevicePicker = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        onOpenDevicePicker={onOpenDevicePicker}
      />
    )
    await user.click(screen.getByTestId('mini-device-indicator'))
    expect(onOpenDevicePicker).toHaveBeenCalledTimes(1)
  })

  it('clicking device indicator does not trigger onExpand', async () => {
    const user = userEvent.setup()
    const onExpand = vi.fn()
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }}
        onPlayPause={vi.fn()}
        onExpand={onExpand}
        onOpenDevicePicker={vi.fn()}
      />
    )
    await user.click(screen.getByTestId('mini-device-indicator'))
    expect(onExpand).not.toHaveBeenCalled()
  })
})

describe('MiniPlaybackBar swipes (#344)', () => {
  const track = { name: 'Test Track', artists: ['Artist 1'], album: 'Test Album' }
  const t = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })
  let now
  beforeEach(() => { now = 0; vi.spyOn(performance, 'now').mockImplementation(() => now) })
  afterEach(() => { vi.restoreAllMocks() })

  function drag(el, points) {
    const [[x0, y0, t0], ...rest] = points
    now = t0
    fireEvent.touchStart(el, t(x0, y0))
    let last = [x0, y0]
    for (const [x, y, tt] of rest) { now = tt; fireEvent.touchMove(el, t(x, y)); last = [x, y] }
    fireEvent.touchEnd(el, t(...last))
  }

  function renderBar(props = {}) {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
        {...props}
      />
    )
    return screen.getByTestId('mini-playback-bar')
  }

  it('swiping left skips to the next track and does not open Now Playing', () => {
    const onNext = vi.fn(); const onExpand = vi.fn()
    const bar = renderBar({ onNext, onPrevious: vi.fn(), onExpand })
    drag(bar, [[300, 20, 0], [200, 20, 50]])
    fireEvent.click(bar)
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onExpand).not.toHaveBeenCalled()
  })

  it('swiping right goes to the previous track', () => {
    const onPrevious = vi.fn()
    const bar = renderBar({ onNext: vi.fn(), onPrevious })
    drag(bar, [[100, 20, 0], [200, 20, 50]])
    expect(onPrevious).toHaveBeenCalledTimes(1)
  })

  it('the cover tilts a little with the finger', () => {
    const bar = renderBar({ onNext: vi.fn(), onPrevious: vi.fn() })
    now = 0; fireEvent.touchStart(bar, t(200, 20))
    now = 50; fireEvent.touchMove(bar, t(160, 20))
    expect(screen.getByTestId('mini-playback-art').style.transform).toBe('rotate(4.29deg) scale(0.933)')
  })

  it('swiping up drags the Now Playing sheet and opens it', () => {
    const onExpandDrag = vi.fn(); const onExpandEnd = vi.fn()
    const bar = renderBar({ onNext: vi.fn(), onPrevious: vi.fn(), onExpandDrag, onExpandEnd })
    drag(bar, [[200, 20, 0], [200, -200, 50]])
    expect(onExpandDrag).toHaveBeenCalled()
    expect(onExpandEnd).toHaveBeenCalledWith(true)
  })

  it('a tap still opens Now Playing', async () => {
    const onExpand = vi.fn()
    const bar = renderBar({ onNext: vi.fn(), onPrevious: vi.fn(), onExpand })
    fireEvent.click(bar)
    expect(onExpand).toHaveBeenCalledTimes(1)
  })
})

describe('MiniPlaybackBar long names (#344)', () => {
  it('the track name sits in a marquee so long names can scroll', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track: { name: 'Little Red Corvette - 2019 Remaster', artists: ['Prince'] }, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    expect(screen.getByText('Little Red Corvette - 2019 Remaster').closest('[data-marquee-box]')).not.toBeNull()
  })
})

describe('MiniPlaybackBar progress line', () => {
  it('shows a thin progress line along the bottom edge, as wide as the track has played', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: { name: 'Song', artists: ['A'], progress_ms: 45000, duration_ms: 180000 }, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    const line = screen.getByTestId('mini-progress-line')
    expect(line).toHaveClass('bottom-0', 'h-0.5', 'bg-accent')
    expect(line.style.width).toBe('25%')
  })

  it('centres the contents in the space above the progress line (#414)', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: { name: 'Song', artists: ['A'], progress_ms: 45000, duration_ms: 180000 }, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    // The line is h-0.5 along the bottom edge, so the bar keeps that much padding below its contents.
    expect(screen.getByTestId('mini-playback-bar')).toHaveClass('pb-0.5')
  })

  it('has no line when the track length is unknown', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: false, track: { name: 'Song', artists: ['A'] }, device: null }}
        onPlayPause={vi.fn()}
        onExpand={vi.fn()}
      />
    )
    expect(screen.queryByTestId('mini-progress-line')).toBeNull()
  })
})

describe('MiniPlaybackBar with no streaming service (#397)', () => {
  const idle = { is_playing: false, track: null, device: null }

  it('invites connecting, and the bar and play button open the connect screen', async () => {
    const onConnect = vi.fn()
    render(<MiniPlaybackBar state={idle} invite={{ album: null, onConnect }} onPlayPause={vi.fn()} onExpand={vi.fn()} />)
    expect(screen.getByText('Not playing')).toBeInTheDocument()
    expect(screen.getByText('Connect a streaming service to play')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(onConnect).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByTestId('mini-playback-bar'))
    expect(onConnect).toHaveBeenCalledTimes(2)
  })

  it('shows the album last opened', () => {
    const album = { service_id: 'a1', name: 'Minuit', artists: ['Lila Moreau'], image_url: null }
    render(<MiniPlaybackBar state={idle} invite={{ album, onConnect: vi.fn() }} onPlayPause={vi.fn()} onExpand={vi.fn()} />)
    expect(screen.getByText('Minuit')).toBeInTheDocument()
    expect(screen.getByText('Connect a streaming service to play')).toBeInTheDocument()
  })
})
