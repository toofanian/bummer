import { useRef } from 'react'
import PlayerSubtitle from './PlayerSubtitle'
import { playerLines } from '../lib/playerTitles'
import { albumArtProps } from '../lib/albumArt'
import { DeviceTypeIcon } from './DevicePicker'
import { PlayIcon, PauseIcon, SpeakerIcon } from './icons'
import useTrackSwipe from '../hooks/useTrackSwipe'
import useSlideText from '../hooks/useSlideText'
import MarqueeText from './ui/MarqueeText'
import ProgressLine from './ui/ProgressLine'

// Swipes (#344): left/right skips (onNext/onPrevious), up raises the Now
// Playing sheet with the finger (onExpandDrag(top), then onExpandEnd(open)).
// The words follow a sideways swipe too, with the next/previous song's words
// coming in from the side (#492). peekSkip(+1 / -1) gives the guess of that
// song (lib/skipGuess, the same guess a skip shows), or null when it isn't
// known: then that side stays empty.
const songKey = t => (t ? t.service_id ?? t.name ?? '' : '')

function SongLines({ track, marquee = false }) {
  if (!track) return null
  const title = playerLines(track).title
  return (
    <>
      {marquee
        ? <MarqueeText data-player-title className="text-sm font-semibold text-text">{title}</MarqueeText>
        : <span className="text-sm font-semibold text-text truncate">{title}</span>}
      <PlayerSubtitle track={track} className="text-xs text-text-dim" />
    </>
  )
}

export default function MiniPlaybackBar({
  state, albumImageUrl, onPlayPause, onExpand, onOpenDevicePicker,
  onNext, onPrevious, onExpandDrag, onExpandEnd, peekSkip, invite = null,
}) {
  const { is_playing, track, device } = state
  const barRef = useRef(null)
  const contentRef = useRef(null)
  const stripRef = useRef(null)
  const guess = delta => {
    const g = track ? peekSkip?.(delta) : null
    return g ? { ...track, ...g } : null
  }
  const nextSong = guess(1)
  const prevSong = guess(-1)
  const slide = useSlideText(stripRef, songKey(track))
  // Previous more than 3 s in restarts the song: the same song slides in.
  const prevRestarts = !!prevSong && songKey(prevSong) === songKey(track)
  useTrackSwipe(barRef, {
    contentRef, onNext, onPrevious, onUpDrag: onExpandDrag, onUpEnd: onExpandEnd, enabled: !!track,
    spin: false, // only the words slide here; the full-screen player spins the cover (Alex, #492)
    onSideDrag: slide.drag,
    onSideEnd: dir => slide.release(dir, dir > 0 && prevRestarts),
  })

  // No streaming service connected (#397): the player stays, as an
  // invitation. It shows the album last opened, and opens the connect screen.
  if (invite) {
    const album = invite.album
    return (
      <div
        data-testid="mini-playback-bar"
        data-tour="player"
        className="fixed left-0 right-0 z-[190] flex items-center gap-3 px-3 bg-bar border-t border-border h-14 cursor-pointer"
        style={{ bottom: `calc(50px + var(--tab-bar-inset))` }}
        onClick={invite.onConnect}
      >
        {album?.image_url
          ? <img {...albumArtProps(album.image_url, 40)} alt="" className="w-10 h-10 rounded object-cover flex-shrink-0" />
          : <div className="w-10 h-10 rounded bg-surface-2 flex items-center justify-center flex-shrink-0 text-text-dim"><SpeakerIcon size={20} /></div>}
        <div className="flex-1 min-w-0 flex flex-col">
          <span className="text-sm font-semibold text-text truncate">{album?.name ?? 'Not playing'}</span>
          <span className="text-xs text-text-dim truncate">Connect a streaming service to play</span>
        </div>
        <button
          aria-label="Play"
          className="tap-target w-[30px] h-[30px] flex items-center justify-center flex-shrink-0 bg-accent border-none text-on-accent p-0 rounded-full transition-[filter] duration-150 hover:bg-accent hover:brightness-110"
          onClick={e => { e.stopPropagation(); invite.onConnect() }}
        >
          <PlayIcon size={15} />
        </button>
      </div>
    )
  }

  // Nothing playing and no device: a quiet player that opens the device picker.
  if (!track && !device && !is_playing) {
    if (!onOpenDevicePicker) return null
    return (
      <div
        data-testid="mini-playback-bar"
        data-tour="player"
        className="fixed left-0 right-0 z-[190] flex items-center gap-3 px-3 bg-bar border-t border-border h-14 cursor-pointer"
        style={{ bottom: `calc(50px + var(--tab-bar-inset))` }}
        onClick={onOpenDevicePicker}
      >
        <div className="w-10 h-10 rounded bg-surface-2 flex items-center justify-center flex-shrink-0 text-text-dim"><SpeakerIcon size={20} /></div>
        <div className="flex-1 min-w-0 flex flex-col">
          <span className="text-sm font-semibold text-text truncate">Not playing</span>
          <span className="text-xs text-text-dim truncate">Connect a device</span>
        </div>
      </div>
    )
  }

  if (!track) return null

  return (
    <div
      ref={barRef}
      data-testid="mini-playback-bar"
      data-tour="player"
      className={`fixed left-0 right-0 z-[190] flex items-center gap-3 px-3 bg-bar border-t border-border h-14 cursor-pointer overflow-hidden ${track.duration_ms > 0 ? 'pb-0.5' : ''}`}
      style={{ bottom: `calc(50px + var(--tab-bar-inset))` }}
      onClick={onExpand}
    >
      {/* The bar pads its bottom by the line's height (pb-0.5) so the contents sit centred above it (#414). */}
      {track.duration_ms > 0 && (
        <ProgressLine
          data-testid="mini-progress-line"
          className="bottom-0 z-10"
          progressMs={track.progress_ms}
          durationMs={track.duration_ms}
          playing={!!is_playing}
          at={state.progress_at}
        />
      )}
      <div className="flex-1 min-w-0 flex items-center gap-3">
        <div ref={contentRef} data-testid="mini-playback-art" className="w-10 h-10 flex-shrink-0">
          {albumImageUrl ? (
            <img {...albumArtProps(albumImageUrl, 40)} alt="" className="w-10 h-10 rounded object-cover" />
          ) : (
            <div className="w-10 h-10 rounded bg-surface-2 flex items-center justify-center text-text-dim"><SpeakerIcon size={20} /></div>
          )}
        </div>

        <div data-testid="mini-text" className="flex-1 min-w-0 overflow-hidden">
          <div ref={stripRef} data-testid="mini-text-strip" className="relative">
            <div data-testid="mini-text-prev" aria-hidden="true" className="absolute inset-y-0 right-full mr-4 w-full flex flex-col">
              <SongLines track={prevSong} />
            </div>
            <div data-testid="mini-text-current" className="flex flex-col">
              <SongLines track={track} marquee />
            </div>
            <div data-testid="mini-text-next" aria-hidden="true" className="absolute inset-y-0 left-full ml-4 w-full flex flex-col">
              <SongLines track={nextSong} />
            </div>
          </div>
        </div>
      </div>

      {device && onOpenDevicePicker && (
        <button
          data-testid="mini-device-indicator"
          aria-label="Select playback device"
          className="bg-transparent border-none cursor-pointer p-0 w-11 h-11 rounded flex items-center justify-center flex-shrink-0"
          style={{ color: device.type !== 'Computer' ? 'var(--color-accent)' : 'var(--color-text-dim)' }}
          onClick={e => {
            e.stopPropagation()
            onOpenDevicePicker()
          }}
        >
          <DeviceTypeIcon type={device.type} size={22} />
        </button>
      )}

      <button
        aria-label={is_playing ? 'Pause' : 'Play'}
        className="tap-target w-[30px] h-[30px] flex items-center justify-center flex-shrink-0 bg-accent border-none text-on-accent p-0 rounded-full transition-[filter] duration-150 hover:bg-accent hover:brightness-110"
        onClick={e => { e.stopPropagation(); onPlayPause() }}
      >
        {is_playing ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
      </button>
    </div>
  )
}
