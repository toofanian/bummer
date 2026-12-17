import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
