// FullScreenNowPlaying.jsx
import { albumArt as fullSizeArt } from '../lib/albumArt'
import PlayerSubtitle from './PlayerSubtitle'
import { playerLines } from '../lib/playerTitles'
import { useState, useEffect, useRef, useImperativeHandle } from 'react'
import { TrackRowsSkeleton } from './ui/Skeleton'
import { DeviceTypeIcon } from './DevicePicker'
import { PlayIcon, PauseIcon } from './icons'
import { formatTime, useDebouncedCallback } from '../utils/playback'
import useSwipeDown from '../hooks/useSwipeDown'
import useTrackSwipe from '../hooks/useTrackSwipe'
import MarqueeText from './ui/MarqueeText'
import ProgressLine from './ui/ProgressLine'
import { useLiveProgress } from '../hooks/useLiveProgress'
import SpotifyAttribution from './SpotifyAttribution'

function ChevronDown() {
  return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
}

// Transport icons with rounded corners: filled shapes with a matching round-joined stroke.
function RoundIcon({ size, children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {children}
    </svg>
  )
}
const PlayGlyph = ({ size }) => <RoundIcon size={size}><path d="M7 4.5v15l12-7.5z" /></RoundIcon>
const PauseGlyph = ({ size }) => <RoundIcon size={size}><rect x="6" y="4.5" width="3.5" height="15" rx="0.8" /><rect x="14.5" y="4.5" width="3.5" height="15" rx="0.8" /></RoundIcon>
const PrevGlyph = ({ size }) => <RoundIcon size={size}><path d="M19 5.5v13L9.5 12z" /><path d="M5.5 5.5v13" fill="none" strokeWidth="2.6" /></RoundIcon>
const NextGlyph = ({ size }) => <RoundIcon size={size}><path d="M5 5.5v13l9.5-6.5z" /><path d="M18.5 5.5v13" fill="none" strokeWidth="2.6" /></RoundIcon>

const lineIcon = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }
const VolumeLowIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" {...lineIcon} aria-hidden="true"><path d="M4 9.5h3l4.5-4v13L7 14.5H4z" fill="currentColor" /><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" /></svg>
const VolumeHighIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" {...lineIcon} aria-hidden="true"><path d="M4 9.5h3l4.5-4v13L7 14.5H4z" fill="currentColor" /><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18.5 6.5a8 8 0 0 1 0 11" /></svg>
const PlayingBars = () => <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="1" y="5" width="2.5" height="8" rx="1" /><rect x="5.75" y="1" width="2.5" height="12" rx="1" /><rect x="10.5" y="7" width="2.5" height="6" rx="1" /></svg>

// Shared slider for progress and volume: thin track, filled part and small
// thumb, 44px tall touch area. Progress is amber; volume (`tone="neutral"`)
// uses the text colour so the two don't look the same (#569). Arrow keys move by `step`.
// Only a drag that starts on the knob moves it (#417): a tap elsewhere on the
// bar does nothing, so a stray touch can't jump the song or the volume. The
// knob follows the finger from where it was grabbed. `onChange` fires while
// dragging; `onCommit` fires once on release; `onScrub` gets the dragged
// value while dragging and null when the drag ends.
const GRAB_RADIUS = 22

function Slider({ label, value, max, step, onChange, onCommit, onScrub, tone = 'accent', className = '' }) {
  const ref = useRef(null)
  const drag = useRef(null)
  const [dragValue, setDragValue] = useState(null)
  const shown = dragValue ?? value
  const pct = max > 0 ? Math.min(100, (shown / max) * 100) : 0
  const interactive = !!(onChange || onCommit)
  const fillClass = tone === 'neutral' ? 'bg-text' : 'bg-accent'

  function handlePointerDown(e) {
    if (!interactive || !max) return
    const rect = ref.current.getBoundingClientRect()
    const knobX = rect.left + (Math.min(1, value / max)) * rect.width
    if (Math.abs(e.clientX - knobX) > GRAB_RADIUS) return
    e.preventDefault()
    ref.current.setPointerCapture?.(e.pointerId)
    drag.current = { pointerId: e.pointerId, startX: e.clientX, startValue: value, width: rect.width, last: value }
    setDragValue(value)
    onScrub?.(value)
  }

  function handlePointerMove(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const next = Math.round(Math.max(0, Math.min(max, d.startValue + ((e.clientX - d.startX) / d.width) * max)))
    d.last = next
    setDragValue(next)
    onScrub?.(next)
    onChange?.(next)
  }

  function handlePointerEnd(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    setDragValue(null)
    onScrub?.(null)
    if (d.last !== d.startValue) onCommit?.(d.last)
  }

  function handleKeyDown(e) {
    if (!interactive) return
    const delta = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key]
    if (delta == null) return
    e.preventDefault()
    const next = Math.max(0, Math.min(max, value + delta))
    onChange?.(next)
    onCommit?.(next)
  }

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={shown}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      className={`relative h-11 flex items-center touch-none ${className}`}
    >
      <div className="relative w-full h-1 rounded-full bg-[color-mix(in_srgb,var(--color-text)_16%,transparent)]">
        <div className={`absolute inset-y-0 left-0 rounded-full ${fillClass}`} style={{ width: `${pct}%` }} />
        <div
          className={`absolute top-1/2 rounded-full ${fillClass} shadow-[0_0_0_3px_var(--color-bar)] transition-[width,height,margin] duration-150 ${dragValue != null ? 'w-4 h-4 -mt-2 -ml-2' : 'w-3 h-3 -mt-1.5 -ml-1.5'} ${interactive ? 'cursor-grab' : ''}`}
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  )
}

// Progress and the compact line tick on their own (#317), so only they
// re-render each second while playing, not the whole screen.
function TrackProgress({ progressMs: snapshotMs, durationMs, playing, at, onSeek }) {
  const liveMs = useLiveProgress({ progressMs: snapshotMs, durationMs, playing, at })
  // While the knob is dragged, the times show where it will land.
  const [scrubMs, setScrubMs] = useState(null)
  const progressMs = scrubMs ?? liveMs
  return (
    <div className="w-full mt-3">
      <Slider label="Track progress" value={liveMs || 0} max={durationMs} step={5000} onCommit={onSeek} onScrub={onSeek ? setScrubMs : undefined} />
      <div className="flex justify-between -mt-2.5 text-[11px] text-text-dim tabular-nums">
        <span>{formatTime(progressMs)}</span>
        <span>-{formatTime(Math.max(0, durationMs - (progressMs || 0)))}</span>
      </div>
    </div>
  )
}

export default function FullScreenNowPlaying({
  state,
  open,
  onClose,
  onPlay,
  onPause,
  onPrevious,
  onNext,
  onSetVolume,
  onFetchTracks,
  onPlayTrack,
  albumSpotifyId,
  albumImageUrl,
  onOpenDevicePicker,
  onSeek,
  detailsAlbum,
  onOpenAlbum,
  sheetRef,
}) {
  const { is_playing, track, device } = state
  const [tracks, setTracks] = useState([])
  const [tracksLoading, setTracksLoading] = useState(false)
  const [volume, setVolume] = useState(50)
  const paneRef = useRef(null)
  const scrollRef = useRef(null)
  const controlsRef = useRef(null)
  const [compact, setCompact] = useState(false)
  // Swipes are caught on a wrapper that never turns; only the cover inside it
  // spins and shrinks, so a swipe during a spin still lands (#413).
  const coverAreaRef = useRef(null)
  const coverRef = useRef(null)
  const { offset, dragging } = useSwipeDown(paneRef, { onDismiss: onClose, scrollRef, enabled: open })
  // Swipe the cover sideways to spin it like a record and skip (#344).
  // The Next and Previous buttons spin it the same way.
  const { spin } = useTrackSwipe(coverAreaRef, { contentRef: coverRef, onNext, onPrevious, enabled: open && !!track })

  // Swipe up on the mini player (#344): it moves the sheet's top with the
  // finger through peek(top), then peek(null) hands back to the open/closed
  // classes, which animate from wherever the finger let go. Imperative so a
  // drag does not re-render the app.
  useImperativeHandle(sheetRef, () => ({
    peek(top) {
      const pane = paneRef.current
      if (!pane) return
      if (top == null) {
        pane.style.transition = ''
        pane.style.translate = ''
        return
      }
      pane.style.transition = 'none'
      pane.style.translate = `0 ${top}px`
    },
  }), [])

  const debouncedSetVolume = useDebouncedCallback(
    (v) => { if (onSetVolume) onSetVolume(v) },
    300
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the track list when nothing is playing
    if (!albumSpotifyId) { setTracks([]); return }
    let cancelled = false
    setTracksLoading(true)
    const promise = onFetchTracks(albumSpotifyId)
    if (!promise || typeof promise.then !== 'function') {
      setTracksLoading(false)
      return () => { cancelled = true }
    }
    promise.then(result => {
      if (!cancelled) { setTracks(result ?? []); setTracksLoading(false) }
    })
    return () => { cancelled = true }
  }, [albumSpotifyId]) // eslint-disable-line react-hooks/exhaustive-deps

  const currentTrackName = track?.name ?? null

  // Compact player shows once the main controls are fully above the scroll pane's top.
  function handleScroll() {
    const pane = scrollRef.current
    const controls = controlsRef.current
    if (!pane || !controls) return
    const hidden = controls.getBoundingClientRect().bottom <= pane.getBoundingClientRect().top
    setCompact(prev => (prev === hidden ? prev : hidden))
  }

  function changeVolume(v) {
    setVolume(v)
    debouncedSetVolume(v)
  }

  function playTrack(t) {
    onPlayTrack?.(`spotify:track:${t.service_id}`, albumSpotifyId ? `spotify:album:${albumSpotifyId}` : null)
  }

  const albumArt = albumImageUrl ? (
    <img
      src={fullSizeArt(albumImageUrl, 640)}
      alt="Album art"
      className="w-full aspect-square object-cover rounded-md shadow-[0_18px_40px_-14px_rgb(0_0_0/0.65)]"
    />
  ) : (
    <div className="w-full aspect-square rounded-md bg-surface-2 flex items-center justify-center text-text-dim text-4xl">&#9835;</div>
  )

  const transform = open ? (offset ? `translateY(${offset}px)` : undefined) : undefined

  return (
    <div
      ref={paneRef}
      role="dialog"
      aria-label="Now playing"
      aria-hidden={!open ? 'true' : undefined}
      className={`fixed inset-0 z-[300] bg-bar flex flex-col ease-out ${dragging ? '' : 'transition-transform duration-300'} ${
        open ? 'translate-y-0' : 'translate-y-full'
      }`}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', transform }}
    >
      {/* Top bar: the close chevron, plus a compact player that slides in once
          the main controls have scrolled out of view (#324). Lives outside the
          scroll pane so it never bounces with the content. */}
      <div className="relative h-14 flex-shrink-0">
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 bg-bar transition-opacity duration-200 ${compact ? 'opacity-100' : 'opacity-0'}`}
          style={{ top: 'calc(-1 * env(safe-area-inset-top, 0px))' }}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 h-px bg-border transition-opacity duration-200 ${compact ? 'opacity-100' : 'opacity-0'}`}
        />
        {track?.duration_ms > 0 && (
          <ProgressLine
            className={`bottom-0 transition-opacity duration-200 ${compact ? 'opacity-100' : 'opacity-0'}`}
            progressMs={track.progress_ms}
            durationMs={track.duration_ms}
            playing={!!is_playing}
            at={state.progress_at}
          />
        )}
        {/* Ends above the h-0.5 progress line so its contents sit centred over it, like the mini player (#414). */}
        <div
          data-testid="now-playing-compact"
          aria-hidden={compact ? undefined : 'true'}
          inert={!compact}
          className={`absolute top-0 bottom-0.5 left-14 right-3 flex items-center gap-3 transition-[opacity,transform] duration-200 ease-out ${
            compact ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
          }`}
        >
          <button
            type="button"
            aria-label="Back to top"
            onClick={() => scrollRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })}
            className="flex-1 min-w-0 h-11 flex items-center gap-3 p-0 bg-transparent border-none text-left cursor-pointer"
          >
            {/* Same art, text and controls as the docked MiniPlaybackBar. */}
            {albumImageUrl ? (
              <img src={albumImageUrl} alt="" className="w-10 h-10 rounded object-cover flex-shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded bg-surface-2 flex-shrink-0" />
            )}
            <span className="min-w-0 flex flex-col">
              <MarqueeText className="text-sm font-semibold text-text">{track?.name ?? ''}</MarqueeText>
              <span className="text-xs text-text-dim truncate">{track?.artists?.join(', ') ?? ''}</span>
            </span>
          </button>
          {device && onOpenDevicePicker && (
            <button
              aria-label="Select playback device"
              className="bg-transparent border-none cursor-pointer p-0 w-11 h-11 rounded flex items-center justify-center flex-shrink-0"
              style={{ color: device.type !== 'Computer' ? 'var(--color-accent)' : 'var(--color-text-dim)' }}
              onClick={onOpenDevicePicker}
            >
              <DeviceTypeIcon type={device.type} />
            </button>
          )}
          <button
            aria-label={is_playing ? 'Pause' : 'Play'}
            onClick={() => is_playing ? onPause() : onPlay()}
            className="tap-target w-9 h-9 flex items-center justify-center flex-shrink-0 bg-accent border-none text-on-accent p-0 rounded-full transition-[filter] duration-150 hover:brightness-110"
          >
            {is_playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
          </button>
        </div>
        <button
          aria-label="Close now playing"
          onClick={onClose}
          className="absolute top-1.5 w-11 h-11 flex items-center justify-center bg-transparent border-none text-text-dim transition-[left,transform,color] duration-200 ease-out hover:text-text"
          style={{ left: compact ? '8px' : '50%', transform: compact ? 'translateX(0)' : 'translateX(-50%)' }}
        >
          <ChevronDown />
        </button>
      </div>

      {/* Scrollable content */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        data-testid="now-playing-scroll"
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-7 pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="max-w-[360px] mx-auto flex flex-col items-center">
          {/* Album art (swipe sideways to skip) */}
          <div ref={coverAreaRef} data-testid="now-playing-cover-swipe" className="w-full">
          <div ref={coverRef} data-testid="now-playing-cover" className="w-full">
          {track && detailsAlbum && onOpenAlbum ? (
            <button
              type="button"
              aria-label={`Open album: ${detailsAlbum.name}`}
              onClick={() => onOpenAlbum(detailsAlbum.service_id, detailsAlbum)}
              className="block w-full mt-2 p-0 border-none bg-transparent cursor-pointer"
            >
              {albumArt}
            </button>
          ) : (
            <div className="w-full mt-2">{albumArt}</div>
          )}
          </div>
          </div>

          {/* Track info */}
          <div className="w-full mt-7 text-center">
            <h2 data-player-title className="font-display font-extrabold text-[28px] leading-[1.1] tracking-normal normal-case text-text truncate">{track ? playerLines(track).title : 'Nothing playing'}</h2>
            {track && <PlayerSubtitle track={track} className="block text-[15px] text-text-dim mt-1" />}
            {track && albumSpotifyId && (
              <SpotifyAttribution url={`https://open.spotify.com/album/${albumSpotifyId}`} className="mt-1" />
            )}
          </div>

          {/* Progress */}
          {track && track.duration_ms != null && (
            <TrackProgress
              progressMs={track.progress_ms}
              durationMs={track.duration_ms}
              playing={!!is_playing}
              at={state.progress_at}
              onSeek={onSeek}
            />
          )}

          {/* Playback controls */}
          <div ref={controlsRef} data-testid="now-playing-controls" className="flex items-center justify-center gap-10 mt-4">
            <button
              aria-label="Previous track"
              onClick={() => spin(-1)}
              className="w-12 h-12 flex items-center justify-center bg-transparent border-none text-text rounded-full transition-transform duration-100 active:scale-90"
            >
              <PrevGlyph size={34} />
            </button>
            <button
              aria-label={is_playing ? 'Pause' : 'Play'}
              onClick={() => is_playing ? onPause() : onPlay()}
              className="w-[72px] h-[72px] flex items-center justify-center bg-accent text-on-accent border-none rounded-full shadow-[0_6px_20px_-6px_var(--color-accent)] transition-transform duration-100 active:scale-95"
            >
              {is_playing ? <PauseGlyph size={30} /> : <PlayGlyph size={30} />}
            </button>
            <button
              aria-label="Next track"
              onClick={() => spin(1)}
              className="w-12 h-12 flex items-center justify-center bg-transparent border-none text-text rounded-full transition-transform duration-100 active:scale-90"
            >
              <NextGlyph size={34} />
            </button>
          </div>

          {/* Volume */}
          <div className="w-full mt-4 flex items-center gap-3 text-text-dim">
            <VolumeLowIcon />
            <Slider label="Volume" value={volume} max={100} step={5} onChange={changeVolume} tone="neutral" className="flex-1" />
            <VolumeHighIcon />
          </div>

          {/* Device */}
          {device && device.type !== 'Computer' && onOpenDevicePicker && (
            <button
              aria-label={`Listening on ${device.name}`}
              onClick={onOpenDevicePicker}
              className="mt-4 inline-flex items-center gap-2 min-h-11 h-11 min-w-11 px-4 rounded-full border-none bg-surface-2 text-[13px] text-text cursor-pointer"
            >
              <span className="text-accent flex"><DeviceTypeIcon type={device.type} /></span>
              <span>{device.name}</span>
            </button>
          )}

          {/* Track list */}
          {track && (
            <div className="w-full mt-6 mb-8 border-t border-border pt-5">
              <div className="flex items-baseline justify-between mb-2">
                <span className="text-[15px] font-semibold text-text">Tracks</span>
              </div>
              {tracksLoading ? (
                <TrackRowsSkeleton />
              ) : tracks.map(t => {
                const isActive = t.name === currentTrackName
                return (
                  <div
                    key={t.track_number}
                    role="button"
                    tabIndex={0}
                    aria-label={`Play ${t.name}`}
                    aria-current={isActive ? 'true' : undefined}
                    className={`flex items-center gap-3 px-2 min-h-11 rounded-md cursor-pointer transition-colors duration-100 active:bg-selected ${
                      isActive ? 'bg-surface-2 text-accent' : 'text-text hover:bg-surface-2'
                    }`}
                    onClick={() => playTrack(t)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playTrack(t) } }}
                  >
                    <span className={`w-5 flex justify-end flex-shrink-0 text-xs tabular-nums ${isActive ? '' : 'text-text-dim'}`}>
                      {isActive ? <PlayingBars /> : t.track_number}
                    </span>
                    <span className={`flex-1 text-sm truncate ${isActive ? 'font-semibold' : ''}`}>{t.name}</span>
                    <span className="text-xs text-text-dim tabular-nums flex-shrink-0">{t.duration}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
