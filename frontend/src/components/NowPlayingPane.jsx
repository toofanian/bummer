import { TrackRowsSkeleton } from './ui/Skeleton'
import PlayerSubtitle from './PlayerSubtitle'
import { playerLines } from '../lib/playerTitles'
import { XIcon } from 'lucide-react'
import { albumArt } from '../lib/albumArt'
import { useEffect, useState } from 'react'

function VinylRecord({ isPlaying, albumImageUrl, size = 180 }) {
  return (
    <svg
      role="img"
      aria-label="Vinyl record"
      width={size}
      height={size}
      viewBox="0 0 200 200"
      style={{
        animation: 'spin-record 3s linear infinite',
        animationPlayState: isPlaying ? 'running' : 'paused',
        display: 'block',
      }}
    >
      <defs>
        <clipPath id="label-clip">
          <circle cx="100" cy="100" r="34" />
        </clipPath>
      </defs>
      {/* Outer record body */}
      <circle cx="100" cy="100" r="99" fill="#111" />
      {/* Groove rings */}
      {[88, 78, 68, 58, 50, 43].map(r => (
        <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#1e1e1e" strokeWidth="1.5" />
      ))}
      {/* Center label — album art or plain disc */}
      {albumImageUrl ? (
        <image
          href={albumArt(albumImageUrl, 300)}
          x="66" y="66" width="68" height="68"
          clipPath="url(#label-clip)"
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <>
          <circle cx="100" cy="100" r="34" fill="#2a2a2a" />
          <circle cx="100" cy="100" r="28" fill="none" stroke="#333" strokeWidth="1" />
        </>
      )}
      {/* Spindle hole */}
      <circle cx="100" cy="100" r="5" fill="#0a0a0a" />
    </svg>
  )
}

/**
 * NowPlayingPane
 *
 * Props:
 *   state           — playback state: { is_playing, track, device }
 *   open            — boolean  whether the pane is visible
 *   onClose         — () => void
 *   onFetchTracks   — (albumId: string) => Promise<Track[]>
 *   albumServiceId  — string | null  service_id of the currently playing album
 *   albumImageUrl   — string | undefined  album art URL for the vinyl label
 */
// Same mark as the phone player's track list.
const PlayingBars = () => <svg data-playing-bars width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="1" y="5" width="2.5" height="8" rx="1" /><rect x="5.75" y="1" width="2.5" height="12" rx="1" /><rect x="10.5" y="7" width="2.5" height="6" rx="1" /></svg>

export default function NowPlayingPane({ state, open, onClose, onFetchTracks, albumServiceId, albumImageUrl, onPlayTrack, detailsAlbum, onOpenAlbum, onConnect = null }) {
  const [tracks, setTracks] = useState([])
  const [tracksLoading, setTracksLoading] = useState(false)

  useEffect(() => {
    if (!albumServiceId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the track list when nothing is playing
      setTracks([])
      return
    }

    let cancelled = false
    setTracksLoading(true)
    const promise = onFetchTracks(albumServiceId)
    // Guard against an onFetchTracks that doesn't return a promise (e.g. bare vi.fn())
    if (!promise || typeof promise.then !== 'function') {
      setTracksLoading(false)
      return () => { cancelled = true }
    }
    promise.then(result => {
      if (!cancelled) {
        setTracks(result ?? [])
        setTracksLoading(false)
      }
    })

    return () => { cancelled = true }
  }, [albumServiceId])  // eslint-disable-line react-hooks/exhaustive-deps

  const { track, device } = state
  const currentTrackName = track?.name ?? null

  const paneClasses = [
    'fixed top-0 right-0 w-[320px] bg-surface border-l border-border flex flex-col z-[150] overflow-y-auto overflow-x-hidden overscroll-y-contain transition-transform duration-[250ms] ease',
    open ? 'translate-x-0' : 'translate-x-[320px]',
  ].join(' ')

  return (
    <aside
      role="complementary"
      aria-label="Now playing"
      aria-hidden={open ? undefined : 'true'}
      className={paneClasses}
      style={{ bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5 border-b border-border flex-shrink-0">
        <span className="text-[15px] font-semibold text-text">Now playing</span>
        <button
          aria-label="Close now playing"
          className="tap-target inline-flex items-center bg-transparent border-none text-text-dim cursor-pointer p-1 rounded transition-colors duration-150 hover:text-text"
          onClick={onClose}
        >
          <XIcon size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Album / artist section */}
      {track ? (
        <div className="px-4 pt-6 pb-4 border-b border-border flex-shrink-0 flex flex-col items-center gap-1">
          <div className="flex justify-center">
            <VinylRecord isPlaying={state.is_playing} albumImageUrl={albumImageUrl} size={180} />
          </div>
          <div className="h-2" aria-hidden="true" />
          {detailsAlbum && onOpenAlbum ? (
            <button
              type="button"
              aria-label={`Open album: ${track.album}`}
              onClick={() => onOpenAlbum(detailsAlbum.service_id, detailsAlbum)}
              data-player-title
              className="text-sm font-semibold text-text mb-0.5 truncate text-center w-full bg-transparent border-none p-0 cursor-pointer hover:underline"
            >
              {playerLines(track).title}
            </button>
          ) : (
            <div data-player-title className="text-sm font-semibold text-text mb-0.5 truncate text-center w-full">{playerLines(track).title}</div>
          )}
          <PlayerSubtitle track={track} className="block text-xs text-text-dim text-center w-full" />
          {device && (
            <div className="text-xs text-text-dim mt-0.5 text-center">Playing on {device.name}</div>
          )}
        </div>
      ) : (
        onConnect ? (
          <div className="p-4 flex flex-col items-start gap-3">
            <p className="m-0 text-sm text-text-dim">Connect a streaming service to play</p>
            <button
              type="button"
              onClick={onConnect}
              className="px-4 min-h-9 rounded-full border-0 bg-accent text-on-accent text-sm font-semibold cursor-pointer hover:bg-accent hover:brightness-110"
            >
              Connect
            </button>
          </div>
        ) : (
          <div className="p-4 text-sm text-text-dim">Nothing playing.</div>
        )
      )}

      {/* Track list */}
      {track && (
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain py-2">
          {albumServiceId === null ? (
            <div className="p-4 text-sm text-text-dim">Track list unavailable.</div>
          ) : tracksLoading ? (
            <TrackRowsSkeleton className="flex flex-col px-4" />
          ) : (
            tracks.map(t => {
              const isActive = t.name === currentTrackName
              const clickable = !!onPlayTrack
              return (
                <div
                  key={t.track_number}
                  data-active={isActive ? 'true' : undefined}
                  className={`now-playing-track-row flex items-center gap-2.5 py-[7px] px-4 transition-colors duration-150${isActive ? ' text-accent' : ''}${clickable ? ' hover:bg-hover active:bg-selected' : ''}`}
                  style={{ cursor: clickable ? 'pointer' : 'default' }}
                  onClick={onPlayTrack ? () => onPlayTrack(`spotify:track:${t.service_id}`, `spotify:album:${albumServiceId}`) : undefined}
                >
                  <span className={`text-xs min-w-[18px] flex justify-end flex-shrink-0 tabular-nums ${isActive ? '' : 'text-text-dim'}`}>{isActive ? <PlayingBars /> : t.track_number}</span>
                  <span className={`text-sm flex-1 truncate ${isActive ? 'font-semibold' : 'text-text font-normal'}`}>{t.name}</span>
                  <span className="text-xs text-text-dim flex-shrink-0">{t.duration}</span>
                </div>
              )
            })
          )}

        </div>
      )}
    </aside>
  )
}
