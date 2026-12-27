// Every player shows the album as its big title, and "track · artist" under
// it (Alex, Dec 27: "everywhere the player big title to be album and then
// subtitle to be track, delimited artist").
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import MiniPlaybackBar from './MiniPlaybackBar'
import PlaybackBar from './PlaybackBar'
import NowPlayingPane from './NowPlayingPane'
import FullScreenNowPlaying from './FullScreenNowPlaying'
import { playerLines } from '../lib/playerTitles'

vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: vi.fn().mockReturnValue(false) }))

const track = { name: 'No Ordinary Love', album: 'Love Deluxe', artists: ['Sade', 'Guest'], progress_ms: 1000, duration_ms: 240000 }
const state = { is_playing: true, track, device: { name: 'My Mac', type: 'Computer' } }

function lines(container) {
  return {
    title: container.querySelector('[data-player-title]')?.textContent,
    subtitle: container.querySelector('[data-player-subtitle]')?.textContent,
  }
}

const EXPECTED = { title: 'Love Deluxe', subtitle: 'No Ordinary Love · Sade, Guest' }

describe('player titles', () => {
  it('playerLines: album title, track then artists; track name when the album is unknown', () => {
    expect(playerLines(track)).toEqual({ title: 'Love Deluxe', track: 'No Ordinary Love', artists: 'Sade, Guest' })
    expect(playerLines({ name: 'Solo', artists: ['A'] })).toEqual({ title: 'Solo', track: null, artists: 'A' })
  })

  it('mini player', () => {
    const { container } = render(<MiniPlaybackBar state={state} onPlayPause={vi.fn()} onExpand={vi.fn()} />)
    expect(lines(container)).toEqual(EXPECTED)
  })

  it('desktop playback bar', () => {
    const { container } = render(<PlaybackBar state={state} onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} />)
    expect(lines(container)).toEqual(EXPECTED)
  })

  it('desktop Now playing pane', () => {
    const { container } = render(<NowPlayingPane state={state} open onClose={vi.fn()} onFetchTracks={vi.fn()} albumServiceId={null} />)
    expect(lines(container)).toEqual(EXPECTED)
  })

  it('phone Now playing screen', () => {
    const { container } = render(
      <FullScreenNowPlaying state={state} open onClose={vi.fn()} onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} onSetVolume={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} />
    )
    expect(lines(container)).toEqual(EXPECTED)
  })
  it('the phone track list heading no longer repeats the album name beside "Tracks"', async () => {
    const album = { service_id: 'a1', name: 'Love Deluxe', image_url: null }
    const { container, findByText } = render(
      <FullScreenNowPlaying state={state} open onClose={vi.fn()} onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} onSetVolume={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} detailsAlbum={album} albumSpotifyId="a1" />
    )
    const heading = (await findByText('Tracks')).parentElement
    expect(heading.textContent).toBe('Tracks')
    expect(container).toBeTruthy()
  })
})
