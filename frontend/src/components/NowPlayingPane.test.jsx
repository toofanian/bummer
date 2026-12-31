import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import NowPlayingPane from './NowPlayingPane'

const PLAYING_STATE = {
  is_playing: true,
  track: {
    name: 'No Ordinary Love',
    album: 'Love Deluxe',
    artists: ['Sade'],
    progress_ms: 45000,
    duration_ms: 240000,
  },
  device: { name: 'My Mac', type: 'Computer' },
}

const IDLE_STATE = {
  is_playing: false,
  track: null,
  device: null,
}

const TRACKS = [
  { track_number: 1, name: 'No Ordinary Love', duration: '4:25', service_id: 'tid1' },
  { track_number: 2, name: 'Feel No Pain',     duration: '5:42', service_id: 'tid2' },
  { track_number: 3, name: 'Like a Tattoo',    duration: '4:02', service_id: 'tid3' },
]

// The playing track's name also shows under the album title, so find the
// one in the track list.
async function trackRowText(name) {
  let found
  await waitFor(() => {
    found = screen.getAllByText(name).find(el => el.closest('.now-playing-track-row'))
    expect(found).toBeTruthy()
  })
  return found
}

describe('NowPlayingPane', () => {
  it('clicking the album name opens the album page', async () => {
    const onOpenAlbum = vi.fn()
    const album = { service_id: 'abc123', name: 'Test Album' }
    render(
      <NowPlayingPane state={PLAYING_STATE} open onClose={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} albumServiceId="abc123" detailsAlbum={album} onOpenAlbum={onOpenAlbum} />
    )
    await userEvent.click(screen.getByRole('button', { name: `Open album: ${PLAYING_STATE.track.album}` }))
    expect(onOpenAlbum).toHaveBeenCalledWith('abc123', album)
  })

  // --- Visibility ---

  it('is not visible in the DOM when open is false', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={false}
        onClose={vi.fn()}
        onFetchTracks={vi.fn()}
        albumServiceId="abc123"
      />
    )
    // The pane should exist in the DOM but be hidden (aria-hidden or off-screen)
    const pane = screen.getByRole('complementary', { hidden: true })
    expect(pane).toHaveAttribute('aria-hidden', 'true')
  })

  it('is visible when open is true', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
      />
    )
    const pane = screen.getByRole('complementary')
    expect(pane).not.toHaveAttribute('aria-hidden', 'true')
  })

  // --- Close button ---

  it('renders a close button', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByRole('button', { name: /close/i })).toBeInTheDocument()
  })

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn()
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={onClose}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  // --- Album / artist info ---

  it('shows the album name when playing', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue([])}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByText('Love Deluxe')).toBeInTheDocument()
  })

  it('shows the artist name when playing', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue([])}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByText('Sade')).toBeInTheDocument()
  })

  it('shows idle message when nothing is playing', () => {
    render(
      <NowPlayingPane
        state={IDLE_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn()}
        albumServiceId={null}
      />
    )
    expect(screen.getByText(/nothing playing/i)).toBeInTheDocument()
  })

  // --- Track list ---

  it('fetches and shows tracks when albumServiceId is provided and pane opens', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(TRACKS)
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    expect(onFetchTracks).toHaveBeenCalledWith('abc123')
    expect(await trackRowText('No Ordinary Love')).toBeInTheDocument()
    expect(await screen.findByText('Feel No Pain')).toBeInTheDocument()
  })

  it('shows unavailable message when albumServiceId is null', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn()}
        albumServiceId={null}
      />
    )
    expect(screen.getByText(/track list unavailable/i)).toBeInTheDocument()
  })

  it('highlights the currently playing track by name', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(TRACKS)
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    const activeTrack = await trackRowText('No Ordinary Love')
    // The element or its parent should indicate it's active
    expect(activeTrack.closest('[data-active="true"]')).not.toBeNull()
  })

  it('marks the playing track like the phone player does: amber, with bars for its number', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(TRACKS)
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    const row = (await trackRowText('No Ordinary Love')).closest('[data-active="true"]')
    expect(row.className).toContain('text-accent')
    expect(row.querySelector('[data-playing-bars]')).not.toBeNull()
  })

  it('closes with an icon, not a text ✕', () => {
    render(<NowPlayingPane state={PLAYING_STATE} open={true} onClose={vi.fn()} onFetchTracks={vi.fn()} albumServiceId={null} />)
    const close = screen.getByRole('button', { name: 'Close now playing' })
    expect(close.querySelector('svg')).not.toBeNull()
    expect(close.textContent).toBe('')
  })

  it('does not mark other tracks as active', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(TRACKS)
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    const inactiveTrack = await screen.findByText('Feel No Pain')
    expect(inactiveTrack.closest('[data-active="true"]')).toBeNull()
  })

  it('shows a loading indicator while tracks are being fetched', async () => {
    let resolve
    const onFetchTracks = vi.fn().mockReturnValue(new Promise(r => { resolve = r }))
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByTestId('tracks-loading')).toBeInTheDocument()
    resolve(TRACKS)
    expect(await trackRowText('No Ordinary Love')).toBeInTheDocument()
  })

  // --- Re-fetch when albumServiceId changes ---

  it('re-fetches tracks when albumServiceId changes', async () => {
    const onFetchTracks = vi.fn().mockResolvedValue(TRACKS)
    const { rerender } = render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="abc123"
      />
    )
    await trackRowText('No Ordinary Love')
    expect(onFetchTracks).toHaveBeenCalledTimes(1)

    rerender(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={onFetchTracks}
        albumServiceId="xyz789"
      />
    )
    await waitFor(() => expect(onFetchTracks).toHaveBeenCalledTimes(2))
    expect(onFetchTracks).toHaveBeenCalledWith('xyz789')
  })

  // --- Vinyl record ---

  it('shows a vinyl record when a track is playing', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue([])}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByRole('img', { name: /vinyl record/i })).toBeInTheDocument()
  })

  it('shows album art on the vinyl record label when albumImageUrl is provided', () => {
    const { container } = render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue([])}
        albumServiceId="abc123"
        albumImageUrl="http://example.com/album.jpg"
      />
    )
    const svgImage = container.querySelector('image[href="http://example.com/album.jpg"]')
    expect(svgImage).not.toBeNull()
  })

  it('does not show a vinyl record when nothing is playing', () => {
    render(
      <NowPlayingPane
        state={IDLE_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn()}
        albumServiceId={null}
      />
    )
    expect(screen.queryByRole('img', { name: /vinyl record/i })).not.toBeInTheDocument()
  })

  // --- Device info ---

  it('shows device name when available', () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue([])}
        albumServiceId="abc123"
      />
    )
    expect(screen.getByText(/My Mac/i)).toBeInTheDocument()
  })

  // --- Click-to-play track rows ---

  it('clicking a track row calls onPlayTrack with the track URI', async () => {
    const onPlayTrack = vi.fn()
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
        onPlayTrack={onPlayTrack}
      />
    )
    const trackName = await screen.findByText('Feel No Pain')
    await userEvent.click(trackName.closest('.now-playing-track-row'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:tid2', 'spotify:album:abc123')
  })

  it('clicking the active track row also calls onPlayTrack', async () => {
    const onPlayTrack = vi.fn()
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
        onPlayTrack={onPlayTrack}
      />
    )
    const trackName = await trackRowText('No Ordinary Love')
    await userEvent.click(trackName.closest('.now-playing-track-row'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:tid1', 'spotify:album:abc123')
  })

  it('track rows have pointer cursor when onPlayTrack is provided', async () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
        onPlayTrack={vi.fn()}
      />
    )
    await screen.findByText('Feel No Pain')
    const rows = document.querySelectorAll('.now-playing-track-row')
    expect(rows.length).toBeGreaterThan(0)
    rows.forEach(row => {
      expect(row).toHaveStyle({ cursor: 'pointer' })
    })
  })

  it('track rows are not clickable when onPlayTrack is not provided', async () => {
    render(
      <NowPlayingPane
        state={PLAYING_STATE}
        open={true}
        onClose={vi.fn()}
        onFetchTracks={vi.fn().mockResolvedValue(TRACKS)}
        albumServiceId="abc123"
      />
    )
    await screen.findByText('Feel No Pain')
    const rows = document.querySelectorAll('.now-playing-track-row')
    expect(rows.length).toBeGreaterThan(0)
    rows.forEach(row => {
      expect(row).toHaveStyle({ cursor: 'default' })
    })
  })


  // --- Press feedback (#287) ---

  it('tints a playable track row on hover and while pressed', async () => {
    render(
      <NowPlayingPane state={PLAYING_STATE} open onClose={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue(TRACKS)} albumServiceId="abc123" onPlayTrack={vi.fn()} />
    )
    const row = (await screen.findByText('Feel No Pain')).closest('.now-playing-track-row')
    expect(row.className).toContain('hover:bg-hover')
    expect(row.className).toContain('active:bg-selected')
  })

  it('gives no press tint to track rows that cannot be played', async () => {
    render(
      <NowPlayingPane state={PLAYING_STATE} open onClose={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue(TRACKS)} albumServiceId="abc123" />
    )
    const row = (await screen.findByText('Feel No Pain')).closest('.now-playing-track-row')
    expect(row.className).not.toContain('active:')
  })
})

describe('NowPlayingPane with no streaming service (#397)', () => {
  it('shows one line and a Connect button', async () => {
    const onConnect = vi.fn()
    render(<NowPlayingPane state={{ is_playing: false, track: null, device: null }} open onClose={vi.fn()} onFetchTracks={vi.fn()} onConnect={onConnect} />)
    expect(screen.getByText('Connect a streaming service to play')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(onConnect).toHaveBeenCalled()
  })
})
