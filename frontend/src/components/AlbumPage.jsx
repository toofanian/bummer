import { ChevronLeftIcon, PlayIcon } from 'lucide-react'
import { ArtistLinks } from './MobileAlbumCard'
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

function SectionTitle({ children }) {
  return <h3 className="text-xs font-semibold tracking-wider uppercase text-text-dim mt-6 mb-1">{children}</h3>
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
  folders = [],
  playingTrackName = null,
  onBack,
  onPlay,
  onPlayTrack,
  onArtistClick,
  onOpenCollection,
}) {
  const artistNames = (album.artists || []).map(a => (typeof a === 'string' ? a : a.name))
  const released = formatReleaseDate(album.release_date, album.release_date_precision)
  const type = formatAlbumType(album.album_type)
  const trackCount = album.total_tracks ?? tracks?.length
  const length = formatTotalLength(totalDurationMs(tracks))
  const added = formatDay(album.added_at)
  const lastPlayed = formatDay(stats?.last_played_at)

  return (
    <div
      data-testid="album-page"
      className="album-page absolute inset-0 z-[50] bg-bg text-text overflow-y-auto overflow-x-hidden overscroll-y-contain"
    >
      <div className="max-w-3xl mx-auto px-5 pt-3 pb-40">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 -ml-2 px-2 py-1.5 min-h-11 bg-transparent border-none text-text-dim hover:text-text cursor-pointer text-sm"
        >
          <ChevronLeftIcon size={18} aria-hidden="true" />
          Back
        </button>

        <div className="flex flex-col items-center text-center gap-4 mt-2 md:flex-row md:items-end md:text-left md:gap-6">
          {album.image_url
            ? <img src={album.image_url} alt={album.name} className="w-56 h-56 md:w-60 md:h-60 rounded-lg object-cover flex-shrink-0 shadow-lg" />
            : <div className="w-56 h-56 md:w-60 md:h-60 rounded-lg bg-surface-2 flex-shrink-0" />}
          <div className="min-w-0 w-full">
            <h2 className="text-2xl font-bold leading-tight text-text">{album.name}</h2>
            <p className="text-base text-text-dim mt-1">
              <ArtistLinks artists={artistNames} onArtistClick={onArtistClick} />
            </p>
            <button
              type="button"
              onClick={() => onPlay(album.service_id)}
              className="mt-4 inline-flex items-center justify-center gap-2 px-6 min-h-11 rounded-full border-none bg-accent text-bg font-semibold text-sm cursor-pointer hover:brightness-110 active:scale-95 transition"
            >
              <PlayIcon size={16} fill="currentColor" aria-hidden="true" />
              Play
            </button>
          </div>
        </div>

        <SectionTitle>Tracks</SectionTitle>
        {tracks == null ? (
          <p className="text-xs text-text-dim py-2">Loading tracks…</p>
        ) : (
          <ol className="-mx-5">
            {tracks.map(t => {
              const playing = playingTrackName != null && t.name === playingTrackName
              return (
                <li
                  key={t.service_id || t.track_number}
                  aria-current={playing ? 'true' : undefined}
                  className={`flex items-center gap-2.5 px-5 py-2.5 min-h-11 cursor-pointer border-t border-border hover:bg-hover active:bg-selected${playing ? ' now-playing bg-now-playing' : ''}`}
                  onClick={() => onPlayTrack(`spotify:track:${t.service_id}`)}
                >
                  <span className="text-xs text-text-dim w-5 text-right flex-shrink-0">{t.track_number}</span>
                  <span className={`text-sm flex-1 min-w-0 truncate text-text${playing ? ' font-semibold' : ''}`}>{t.name}</span>
                  <span className="text-xs text-text-dim flex-shrink-0">{t.duration}</span>
                </li>
              )
            })}
          </ol>
        )}

        <SectionTitle>About</SectionTitle>
        <dl>
          {released && <Row label="Released">{released}</Row>}
          {album.label && <Row label="Label">{album.label}</Row>}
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

        <SectionTitle>Your library</SectionTitle>
        <dl>
          {added && <Row label="Added">{added}</Row>}
          {stats && (
            <Row label="Plays" testId="album-plays">
              {stats.play_count}{lastPlayed ? ` · last ${lastPlayed}` : ''}
            </Row>
          )}
          {(collections.length > 0 || folders.length > 0) && (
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
                {folders.map(f => (
                  <span key={f.id} className="px-2.5 py-1 rounded-full border border-dashed border-border text-xs text-text-dim">
                    {f.name}
                  </span>
                ))}
              </div>
            </Row>
          )}
        </dl>
      </div>
    </div>
  )
}
