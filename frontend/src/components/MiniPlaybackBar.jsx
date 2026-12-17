import { albumArtProps } from '../lib/albumArt'
import { DeviceTypeIcon } from './DevicePicker'
import { PlayIcon, PauseIcon, SpeakerIcon } from './icons'

export default function MiniPlaybackBar({ state, albumImageUrl, onPlayPause, onExpand, onOpenDevicePicker }) {
  const { is_playing, track, device } = state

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
      data-testid="mini-playback-bar"
      data-tour="player"
      className="fixed left-0 right-0 z-[190] flex items-center gap-3 px-3 bg-bar border-t border-border h-14 cursor-pointer"
      style={{ bottom: `calc(50px + var(--tab-bar-inset))` }}
      onClick={onExpand}
    >
      {albumImageUrl ? (
        <img {...albumArtProps(albumImageUrl, 40)} alt="" className="w-10 h-10 rounded object-cover flex-shrink-0" />
      ) : (
        <div className="w-10 h-10 rounded bg-surface-2 flex items-center justify-center flex-shrink-0 text-text-dim"><SpeakerIcon size={20} /></div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <span className="text-sm font-semibold text-text truncate">{track.name}</span>
        <span className="text-xs text-text-dim truncate">{track.artists.join(', ')}</span>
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
          <DeviceTypeIcon type={device.type} />
        </button>
      )}

      <button
        aria-label={is_playing ? 'Pause' : 'Play'}
        className="tap-target w-9 h-9 flex items-center justify-center flex-shrink-0 bg-accent border-none text-on-accent p-0 rounded-full transition-[filter] duration-150 hover:bg-accent hover:brightness-110"
        onClick={e => { e.stopPropagation(); onPlayPause() }}
      >
        {is_playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
    </div>
  )
}
