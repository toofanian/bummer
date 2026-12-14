// Album details entry points on the now-playing views (#208).
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MiniPlaybackBar from './MiniPlaybackBar'
import PlaybackBar from './PlaybackBar'
import FullScreenNowPlaying from './FullScreenNowPlaying'
import NowPlayingPane from './NowPlayingPane'

const ALBUM = { service_id: 'alb1', name: 'Love Deluxe', artists: ['Sade'], image_url: 'https://example.com/art.jpg' }
const TRACK = { name: 'No Ordinary Love', album: 'Love Deluxe', artists: ['Sade'], progress_ms: 1000, duration_ms: 240000 }
const STATE = { is_playing: true, track: TRACK, device: { name: 'Mac', type: 'Computer' } }

function rightClick(el) {
  const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  el.dispatchEvent(evt)
  return evt
}

describe('now-playing album details', () => {
  it('MiniPlaybackBar: ⓘ opens details without expanding; right-click on art too', async () => {
    const onExpand = vi.fn()
    const onShowDetails = vi.fn()
    render(<MiniPlaybackBar state={STATE} albumImageUrl={ALBUM.image_url} onPlayPause={vi.fn()} onExpand={onExpand} detailsAlbum={ALBUM} onShowDetails={onShowDetails} />)
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Love Deluxe' }))
    expect(onShowDetails).toHaveBeenCalledWith('alb1', ALBUM)
    expect(onExpand).not.toHaveBeenCalled()
    rightClick(screen.getByTestId('now-playing-art'))
    expect(onShowDetails).toHaveBeenCalledTimes(2)
  })

  it('MiniPlaybackBar: tap on the bar still expands', async () => {
    const onExpand = vi.fn()
    render(<MiniPlaybackBar state={STATE} albumImageUrl={ALBUM.image_url} onPlayPause={vi.fn()} onExpand={onExpand} detailsAlbum={ALBUM} onShowDetails={vi.fn()} />)
    await userEvent.click(screen.getByText('No Ordinary Love'))
    expect(onExpand).toHaveBeenCalled()
  })

  it('PlaybackBar: ⓘ opens details without jumping to the album', async () => {
    const onFocusAlbum = vi.fn()
    const onShowDetails = vi.fn()
    render(<PlaybackBar state={STATE} onPlay={vi.fn()} onPause={vi.fn()} paneOpen={false} onTogglePane={vi.fn()} albumImageUrl={ALBUM.image_url} nowPlayingServiceId="alb1" onFocusAlbum={onFocusAlbum} detailsAlbum={ALBUM} onShowDetails={onShowDetails} />)
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Love Deluxe' }))
    expect(onShowDetails).toHaveBeenCalledWith('alb1', ALBUM)
    expect(onFocusAlbum).not.toHaveBeenCalled()
    expect(rightClick(screen.getByTestId('now-playing-art')).defaultPrevented).toBe(true)
    expect(onShowDetails).toHaveBeenCalledTimes(2)
  })

  it('FullScreenNowPlaying: ⓘ on the art opens details', async () => {
    const onShowDetails = vi.fn()
    render(<FullScreenNowPlaying state={STATE} open onClose={vi.fn()} onPlay={vi.fn()} onPause={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} onSetVolume={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} onPlayTrack={vi.fn()} albumSpotifyId="alb1" albumImageUrl={ALBUM.image_url} onFetchDevices={vi.fn().mockResolvedValue([])} onTransferPlayback={vi.fn()} detailsAlbum={ALBUM} onShowDetails={onShowDetails} />)
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Love Deluxe' }))
    expect(onShowDetails).toHaveBeenCalledWith('alb1', ALBUM)
    rightClick(screen.getByTestId('now-playing-art'))
    expect(onShowDetails).toHaveBeenCalledTimes(2)
  })

  it('NowPlayingPane: ⓘ next to the album name opens details', async () => {
    const onShowDetails = vi.fn()
    render(<NowPlayingPane state={STATE} open onClose={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} albumServiceId="alb1" albumImageUrl={ALBUM.image_url} onPlayTrack={vi.fn()} detailsAlbum={ALBUM} onShowDetails={onShowDetails} />)
    await userEvent.click(screen.getByRole('button', { name: 'Album details: Love Deluxe' }))
    expect(onShowDetails).toHaveBeenCalledWith('alb1', ALBUM)
    rightClick(screen.getByTestId('now-playing-art'))
    expect(onShowDetails).toHaveBeenCalledTimes(2)
  })

  it('renders no ⓘ without a details album', () => {
    render(<MiniPlaybackBar state={STATE} albumImageUrl={ALBUM.image_url} onPlayPause={vi.fn()} onExpand={vi.fn()} onShowDetails={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Album details/ })).toBeNull()
  })
})
