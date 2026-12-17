import { albumArt } from '../lib/albumArt'
import { TrackRowsSkeleton } from './ui/Skeleton'
import { useEffect, useRef, useState } from 'react'
import { isPlayingTrack } from '../lib/nowPlaying'
import { PlayIcon, PlusIcon } from 'lucide-react'
import PageBar from './PageBar'
import { ArtistLinks } from './MobileAlbumCard'
import NameLinks, { LINK_CLASS } from './NameLinks'
import { splitLabels } from '../lib/labels'
import { ROTATION_LEVELS } from '../lib/rotation'
import { RotationSymbol } from './library/RotationMenu'
import { formatReleaseDate, formatAlbumType, totalDurationMs, formatTotalLength } from '../utils/albumDetails'

function formatDay(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

function Row({ label, children, testId }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-20 flex-shrink-0 text-text-dim">{label}</dt>
      <dd className="flex-1 min-w-0 text-text" data-testid={testId}>{children}</dd>
    </div>
  )
}

// Core / High / Low / Situational (#312). Tapping the chosen level clears it.
function RotationSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Rotation" className="inline-flex rounded border border-border overflow-hidden">
      {ROTATION_LEVELS.map((l, i) => {
        const on = value === l.value
        return (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={`min-h-7 px-2 py-1 inline-flex items-center gap-1 text-xs font-semibold rounded-none border-0 ${i > 0 ? 'border-l border-solid border-border' : ''} ${
              on ? 'bg-accent text-on-accent hover:bg-accent' : 'bg-transparent text-text-dim hover:bg-hover hover:text-text'
            }`}
            onClick={() => onChange(on ? null : l.value)}
          >
            <RotationSymbol level={l.value} size={12} />
            {l.label}
          </button>
        )
      })}
    </div>
  )
}

function SectionTitle({ children }) {
  return <h3 className="text-[15px] font-semibold text-text mt-7 mb-1.5">{children}</h3>
}

/**
 * Album page (#208). Clicking an album anywhere in the app opens this page
 * in the main content area; playback starts from its Play button or a track.
 * tracks / stats are null while they load.
 */
export default function AlbumPage({
  album,
  tracks,
  stats,
  collections = [],
  playingTrack = null,
  backLabel = 'Back',
  onBack,
  onPlay,
  onPlayTrack,
  onArtistClick,
  onLabelClick,
  onOpenCollection,
  rotation = null,
  onSetRotation,
  // An album from Spotify that isn't saved (#365): Add to library instead of
  // the library details.
  inLibrary = true,
  onAddToLibrary,
  adding = false,
}) {
  const artistNames = (album.artists || []).map(a => (typeof a === 'string' ? a : a.name))
  const released = formatReleaseDate(album.release_date, album.release_date_precision)
  const type = formatAlbumType(album.album_type)
  const trackCount = album.total_tracks ?? tracks?.length
  const length = formatTotalLength(totalDurationMs(tracks))
  const added = formatDay(album.added_at)
  const lastPlayed = formatDay(stats?.last_played_at)

  // The tapped track stays marked until Spotify reports it, so the row
  // doesn't flicker off while playback starts (#308). Dropped if the play
  // fails, and after a while in case Spotify never reports it.
  const [pendingTrack, setPendingTrack] = useState(null)
  if (pendingTrack && isPlayingTrack(pendingTrack, playingTrack)) setPendingTrack(null)
  const pendingTimer = useRef(null)
  useEffect(() => () => clearTimeout(pendingTimer.current), [])

  async function playTrack(t) {
    setPendingTrack(t)
    clearTimeout(pendingTimer.current)
    pendingTimer.current = setTimeout(() => setPendingTrack(p => (p === t ? null : p)), 10000)
    const err = await onPlayTrack(`spotify:track:${t.service_id}`, `spotify:album:${album.service_id}`)
    if (err) setPendingTrack(p => (p === t ? null : p))
  }

  const trackList = tracks == null ? (
    <TrackRowsSkeleton />
  ) : (
    <ol>
      {tracks.map(t => {
        const playing = pendingTrack ? t === pendingTrack : isPlayingTrack(t, playingTrack)
        return (
          <li
            key={t.service_id || t.track_number}
            aria-current={playing ? 'true' : undefined}
            className={`flex items-center gap-3 px-3 py-2 min-h-11 md:min-h-10 rounded-md cursor-pointer hover:bg-hover active:bg-now-playing${playing ? ' now-playing bg-now-playing' : ''}`}
            onClick={() => playTrack(t)}
          >
            <span className="text-xs text-text-dim w-5 text-right flex-shrink-0 tabular-nums">{t.track_number}</span>
            <span className={`text-sm flex-1 min-w-0 truncate text-text${playing ? ' font-semibold' : ''}`}>{t.name}</span>
            <span className="text-xs text-text-dim flex-shrink-0 tabular-nums">{t.duration}</span>
          </li>
        )
      })}
    </ol>
  )

  return (
    <div
      data-testid="album-page"
      className="album-page absolute inset-0 z-[50] bg-bg text-text flex flex-col overflow-hidden md:pb-20"
    >
      {/* The bar stays outside the scroll pane so an iOS bounce can't drag it down (#291). */}
      <PageBar title="Album info" backLabel={backLabel} onBack={onBack} />
      <div data-testid="album-page-scroll" data-nav-scroll="album" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain md:overflow-hidden md:flex md:flex-col">
        {/*
          Desktop (md+): a 340px sidebar with Back, art, title, Play and the
          details, scrolling on its own; the tracks fill the right column.
          Phones: the sidebar is display: contents, so its header and details
          sit above and below the tracks by their order classes.
        */}
        <div data-testid="album-page-layout" className="flex flex-col md:grid md:grid-cols-[340px_minmax(0,1fr)] md:flex-1 md:min-h-0">
          <aside data-testid="album-page-side" data-nav-scroll="album-side" className="contents md:block md:col-start-1 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain md:border-r md:border-border md:px-6 md:pt-5 md:pb-8">
            <div data-testid="album-page-header" className="order-1 px-5 md:px-0 pt-4 md:pt-0">
              {album.image_url
                ? <img src={albumArt(album.image_url, 640)} alt={album.name} className="w-56 h-56 mx-auto md:mx-0 md:w-full md:h-auto md:aspect-square mt-1 rounded-[3px] object-cover flex-shrink-0 shadow-lg" />
                : <div className="w-56 h-56 mx-auto md:mx-0 md:w-full md:h-auto md:aspect-square mt-1 rounded-[3px] flex-shrink-0 bg-surface-2" />}
              <div className="text-center md:text-left">
                <h2 className="font-display font-normal text-[22px] uppercase tracking-[0.02em] leading-[1.1] mt-4 text-text break-words">{album.name}</h2>
                <p className="text-base text-text-dim mt-1">
                  <ArtistLinks artists={artistNames} onArtistClick={onArtistClick} linkClassName={LINK_CLASS} />
                </p>
                <div className="mt-4 flex gap-2 justify-center md:justify-start">
                  <button
                    type="button"
                    onClick={() => onPlay(album.service_id)}
                    className={`${inLibrary ? 'w-full md:w-auto' : 'flex-1 md:flex-none'} inline-flex items-center justify-center gap-2 px-6 min-h-11 rounded-full border-none bg-accent text-on-accent font-semibold text-sm cursor-pointer hover:brightness-110 active:scale-95 transition`}
                  >
                    <PlayIcon size={16} fill="currentColor" aria-hidden="true" />
                    Play
                  </button>
                  {!inLibrary && onAddToLibrary && (
                    <button
                      type="button"
                      disabled={adding}
                      onClick={() => onAddToLibrary(album)}
                      className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-5 min-h-11 rounded-full border border-solid border-border bg-transparent text-text font-semibold text-sm cursor-pointer hover:bg-hover active:scale-95 transition disabled:opacity-60 disabled:cursor-default"
                    >
                      <PlusIcon size={16} aria-hidden="true" />
                      {adding ? 'Adding…' : 'Add to library'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div data-testid="album-page-details" className="order-3 px-5 md:px-0 pb-40 md:pb-0">
              <section>
                <SectionTitle>About</SectionTitle>
                <dl>
                  {released && <Row label="Released">{released}</Row>}
                  {album.label && <Row label="Label"><NameLinks names={splitLabels(album.label)} onClick={onLabelClick} /></Row>}
                  {type && <Row label="Type">{type}</Row>}
                  {trackCount != null && (
                    <Row label="Tracks" testId="album-tracks-summary">
                      {trackCount} {trackCount === 1 ? 'track' : 'tracks'}{length ? ` · ${length}` : ''}
                    </Row>
                  )}
                </dl>
                {album.copyright && (
                  <p data-testid="album-copyright" className="text-xs text-text-dim mt-2">{album.copyright}</p>
                )}
              </section>

              {inLibrary && <section>
                <SectionTitle>Your library</SectionTitle>
                <dl>
                  {onSetRotation && (
                    <Row label="Rotation">
                      <RotationSwitch value={rotation} onChange={level => onSetRotation(album.service_id, level)} />
                    </Row>
                  )}
                  {added && <Row label="Added">{added}</Row>}
                  {stats && (
                    <Row label="Plays" testId="album-plays">
                      {stats.play_count}{lastPlayed ? ` · last ${lastPlayed}` : ''}
                    </Row>
                  )}
                  {collections.length > 0 && (
                    <Row label="In">
                      <div className="flex flex-wrap gap-1.5">
                        {collections.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            className="px-2.5 py-1 rounded-full bg-surface-2 border border-border text-xs text-text cursor-pointer hover:border-accent"
                            onClick={() => onOpenCollection(c.id)}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    </Row>
                  )}
                </dl>
              </section>}
            </div>
          </aside>

          <section data-testid="album-page-tracks" data-nav-scroll="album-tracks" aria-label="Tracks" className="order-2 min-w-0 px-2 md:px-6 pt-4 md:pt-5 md:pb-8 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
            <div className="max-w-[760px]">
              {trackList}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
