import { albumArtProps } from '../lib/albumArt'
import PlayerSubtitle from './PlayerSubtitle'
import { playerLines } from '../lib/playerTitles'
import MarqueeText from './ui/MarqueeText'
import { useState, useRef, useEffect, useCallback } from 'react'
import { DeviceTypeIcon } from './DevicePicker'
import { PlayIcon, PauseIcon, PreviousIcon, NextIcon, VolumeIcon, SpeakerIcon } from './icons'
import { formatTime, useDebouncedCallback } from '../utils/playback'
import { useLiveProgress } from '../hooks/useLiveProgress'

function VinylIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="9" cy="9" r="8" />
      <circle cx="9" cy="9" r="5" />
      <circle cx="9" cy="9" r="2" fill="currentColor" stroke="none" />
    </svg>
  )
}

const THUMB = 12

function ProgressBar({ progressMs: snapshotMs, durationMs, playing, at, onSeek }) {
  const barRef = useRef(null)
  const progressMs = useLiveProgress({ progressMs: snapshotMs, durationMs, playing, at })
  const pct = durationMs > 0 ? Math.min(1, (progressMs || 0) / durationMs) : 0

  const getPositionFromPointer = useCallback((e) => {
    const rect = barRef.current.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    return Math.round(ratio * durationMs)
  }, [durationMs])

  function handlePointerDown(e) {
    if (!onSeek || !durationMs) return
    e.preventDefault()
    barRef.current.setPointerCapture?.(e.pointerId)
    onSeek(getPositionFromPointer(e))
  }

  function handlePointerMove(e) {
    if (!onSeek || !barRef.current.hasPointerCapture?.(e.pointerId)) return
    onSeek(getPositionFromPointer(e))
  }

  return (
    <div className="flex items-center gap-1.5 w-full max-w-[600px]">
      <span className="text-xs text-text-dim min-w-8 tabular-nums text-right">{formatTime(progressMs)}</span>
      <div
        ref={barRef}
        role="slider"
        aria-label="Track progress"
        aria-valuemin={0}
        aria-valuemax={durationMs || 0}
        aria-valuenow={progressMs || 0}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="flex-1 h-1.5 rounded-sm relative overflow-hidden"
        style={{ cursor: onSeek ? 'pointer' : 'default', background: 'color-mix(in srgb, var(--color-text-dim) 25%, transparent)' }}
      >
        <div
          className="absolute left-0 top-0 bottom-0 rounded-sm transition-[width] duration-300 ease-linear"
          style={{ background: 'var(--color-accent)', width: `${pct * 100}%` }}
        />
      </div>
      <span className="text-xs text-text-dim min-w-8 tabular-nums">{formatTime(durationMs)}</span>
    </div>
  )
}

function VolumeSlider({ value, onChange }) {
  const containerRef = useRef(null)

  function getValueFromPointer(e) {
    const rect = containerRef.current.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    return Math.round(pct * 100)
  }

  function handlePointerDown(e) {
    e.preventDefault()
    containerRef.current.setPointerCapture(e.pointerId)
    onChange(getValueFromPointer(e))
  }

  function handlePointerMove(e) {
    if (!containerRef.current.hasPointerCapture(e.pointerId)) return
    onChange(getValueFromPointer(e))
  }

  function handleKeyDown(e) {
    let next = value
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(100, value + 5)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, value - 5)
    if (next !== value) { e.preventDefault(); onChange(next) }
  }

  const pct = value / 100
  return (
    <div className="flex items-center gap-1.5">
      <VolumeIcon />
      <div
        ref={containerRef}
        role="slider"
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={handleKeyDown}
        style={{ position: 'relative', width: '100px', height: `${THUMB}px`, cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0 }}
      >
        <div style={{ position: 'absolute', left: 0, right: 0, height: '4px', background: 'color-mix(in srgb, var(--color-text-dim) 25%, transparent)', borderRadius: '2px' }} />
        <div style={{ position: 'absolute', left: 0, width: `calc(${pct} * 100%)`, height: '4px', background: 'var(--color-accent)', borderRadius: '2px' }} />
        <div style={{ position: 'absolute', left: `calc(${pct} * (100% - ${THUMB}px))`, width: `${THUMB}px`, height: `${THUMB}px`, borderRadius: '50%', background: 'var(--color-accent)' }} />
      </div>
    </div>
  )
}

/**
 * PlaybackBar
 *
 * Props:
 *   state               — playback state from usePlayback: { is_playing, track, device }
 *   onPlay              — () => void
 *   onPause             — () => void
 *   onPrevious          — () => void   previous track
 *   onNext              — () => void   next track
 *   onSetVolume         — (n: number) => void   set volume 0–100 (debounced internally)
 *   paneOpen            — boolean
 *   onTogglePane        — () => void
 *   albumImageUrl       — string | null
 *   message             — { code: string, text: string } | null
 *   nowPlayingServiceId — string | null
 *   onFocusAlbum        — (albumId: string) => void
 *   onOpenDevicePicker  — () => void   called when "Connect a device" or device indicator is clicked
 */
export default function PlaybackBar({
  state,
  onPlay: onPlayProp,
  onPause,
  onPrevious: onPreviousProp,
  onNext: onNextProp,
  onSetVolume: onSetVolumeProp,
  onSeek,
  paneOpen,
  onTogglePane,
  albumImageUrl,
  message,
  nowPlayingServiceId,
  onFocusAlbum,
  onOpenDevicePicker: onOpenDevicePickerProp,
  invite = null,
}) {
  // No streaming service connected (#397): the bar stays, as an invitation.
  // Play, the device button and the line open the connect screen.
  const onPlay = invite ? invite.onConnect : onPlayProp
  const onOpenDevicePicker = invite ? invite.onConnect : onOpenDevicePickerProp
  const onPrevious = invite ? undefined : onPreviousProp
  const onNext = invite ? undefined : onNextProp
  const onSetVolume = invite ? null : onSetVolumeProp
  const { is_playing, track, device } = state
  const [volume, setVolume] = useState(state?.device?.volume_percent ?? 50)

  // Follow the device's volume when Spotify reports a new one.
  const deviceVolume = state?.device?.volume_percent
  const [lastDeviceVolume, setLastDeviceVolume] = useState(deviceVolume)
  if (deviceVolume !== lastDeviceVolume) {
    setLastDeviceVolume(deviceVolume)
    if (deviceVolume != null) setVolume(deviceVolume)
  }

  const isError = message?.code && message.code !== 'INFO'

  const debouncedSetVolume = useDebouncedCallback(
    (v) => { if (onSetVolume) onSetVolume(v) },
    300
  )

  const playPauseInFlight = useRef(false)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key !== ' ') return
      const tag = document.activeElement?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea') return
      e.preventDefault()
      if (playPauseInFlight.current) return
      playPauseInFlight.current = true
      const action = is_playing ? onPause() : onPlay()
      Promise.resolve(action).finally(() => {
        playPauseInFlight.current = false
      })
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [is_playing, onPause, onPlay])

  return (
    <div
      role="region"
      aria-label="Playback bar"
      data-tour="player"
      className="fixed bottom-0 left-0 right-0 min-h-20 bg-bar border-t border-border grid grid-cols-[1fr_auto_1fr] items-center px-4 pb-[env(safe-area-inset-bottom,0px)] z-[200] gap-2 overflow-hidden"
    >
      {/* LEFT ZONE: album art + track info */}
      <div data-testid="playback-left" className="flex items-center gap-2.5 min-w-0 overflow-hidden">
        <div
          className={`flex items-center gap-2.5 min-w-0 border border-border rounded-[3px] p-1.5 transition-colors duration-150 ${track && nowPlayingServiceId ? 'cursor-pointer hover:bg-hover' : ''}`}
          onClick={track && nowPlayingServiceId ? () => onFocusAlbum(nowPlayingServiceId) : undefined}
          role={track && nowPlayingServiceId ? 'button' : undefined}
          aria-label={track && nowPlayingServiceId ? 'Go to now playing album' : undefined}
          tabIndex={track && nowPlayingServiceId ? 0 : undefined}
          onKeyDown={track && nowPlayingServiceId ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFocusAlbum(nowPlayingServiceId) } } : undefined}
        >
          {invite?.album?.image_url && !track ? (
            <img
              {...albumArtProps(invite.album.image_url, 40)}
              alt="Album art"
              className="w-10 h-10 bg-surface-2 rounded flex-shrink-0 object-cover"
            />
          ) : albumImageUrl ? (
            <img
              {...albumArtProps(albumImageUrl, 40)}
              alt="Album art"
              className="w-10 h-10 bg-surface-2 rounded flex items-center justify-center flex-shrink-0 text-text-dim text-lg object-cover"
            />
          ) : (
            <div role="img" aria-label="Album art" className="w-10 h-10 bg-surface-2 rounded flex items-center justify-center flex-shrink-0 text-text-dim"><SpeakerIcon size={20} /></div>
          )}

          <div className="flex flex-col min-w-0 overflow-hidden">
            {track ? (
              <>
                <MarqueeText data-player-title className="text-sm font-semibold text-text">{playerLines(track).title}</MarqueeText>
                <PlayerSubtitle track={track} className="text-xs text-text-dim" />
              </>
            ) : invite ? (
              <button
                className="bg-transparent border-none cursor-pointer p-0 text-left flex flex-col hover:bg-transparent min-w-0"
                onClick={invite.onConnect}
              >
                <span className="text-sm font-semibold text-text truncate">{invite.album?.name ?? 'Not playing'}</span>
                <span className="text-xs text-text-dim hover:text-text truncate">Connect a streaming service to play</span>
              </button>
            ) : (!device && !is_playing && onOpenDevicePicker) ? (
              <button
                className="bg-transparent border-none cursor-pointer p-0 text-left flex flex-col hover:bg-transparent"
                onClick={onOpenDevicePicker}
              >
                <span className="text-sm font-semibold text-text">Not playing</span>
                <span className="text-xs text-text-dim hover:text-text">Connect a device</span>
              </button>
            ) : (
              <span className="text-sm font-semibold text-text-dim">Not playing</span>
            )}
          </div>
        </div>
      </div>

      {/* CENTER ZONE: transport controls + progress bar */}
      <div data-testid="playback-center" className="flex flex-col items-center gap-1.5 flex-shrink-0 md:min-w-[500px]">
        <div className="flex items-center gap-2">
          <button
            aria-label="Previous track"
            className="bg-transparent border-none text-text-dim cursor-pointer p-1.5 rounded-full text-sm leading-none flex items-center justify-center transition-colors duration-150"
            onClick={onPrevious}
          >
            <PreviousIcon />
          </button>

          {is_playing ? (
            <button
              aria-label="Pause"
              data-prominent="true"
              className="bg-accent hover:bg-accent hover:brightness-110 border-none text-on-accent cursor-pointer w-8 h-8 p-0 rounded-full text-base leading-none flex items-center justify-center transition-[transform,background] duration-150 flex-shrink-0"
              onClick={onPause}
            >
              <PauseIcon />
            </button>
          ) : (
            <button
              aria-label="Play"
              data-prominent="true"
              className="bg-accent hover:bg-accent hover:brightness-110 border-none text-on-accent cursor-pointer w-8 h-8 p-0 rounded-full text-base leading-none flex items-center justify-center transition-[transform,background] duration-150 flex-shrink-0"
              onClick={() => onPlay()}
            >
              <PlayIcon />
            </button>
          )}

          <button
            aria-label="Next track"
            className="bg-transparent border-none text-text-dim cursor-pointer p-1.5 rounded-full text-sm leading-none flex items-center justify-center transition-colors duration-150"
            onClick={onNext}
          >
            <NextIcon />
          </button>
        </div>

        {track && track.duration_ms != null && (
          <ProgressBar progressMs={track.progress_ms} durationMs={track.duration_ms} playing={!!state.is_playing} at={state.progress_at} onSeek={onSeek} />
        )}

        {message && (
          <span
            role="status"
            className="text-xs truncate max-w-[420px]"
            style={{ color: isError ? 'rgba(255,100,100,0.85)' : 'var(--color-text-dim)' }}
          >{message.text}</span>
        )}
      </div>

      {/* RIGHT ZONE: volume + device name + pane toggle */}
      <div data-testid="playback-right" className="flex items-center gap-2 justify-end min-w-0">
        {onSetVolume != null && (
          <VolumeSlider
            value={volume}
            onChange={(v) => { setVolume(v); debouncedSetVolume(v) }}
          />
        )}

        {onOpenDevicePicker && (
          <button
            data-testid="device-indicator"
            aria-label="Select playback device"
            className="bg-transparent border-none cursor-pointer p-1 rounded flex items-center justify-center"
            style={{ color: device?.type && device.type !== 'Computer' ? 'var(--color-accent)' : 'var(--color-text-dim)' }}
            onClick={() => onOpenDevicePicker()}
          >
            <DeviceTypeIcon type={device?.type} />
          </button>
        )}

        <button
          aria-label="Now playing"
          aria-pressed={paneOpen}
          className={`bg-transparent border-none text-text-dim cursor-pointer p-1.5 rounded text-[22px] leading-none flex items-center justify-center transition-colors duration-150${paneOpen ? ' text-text bg-surface-2' : ''}`}
          onClick={onTogglePane}
        >
          <VinylIcon />
        </button>
      </div>
    </div>
  )
}
