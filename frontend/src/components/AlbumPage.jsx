import { PlayIcon } from 'lucide-react'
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
  return <h3 className="text-xs font-semibold tracking-wider uppercase text-text-dim mt-5 mb-1">{children}</h3>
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

  const trackList = tracks == null ? (
    <p className="text-xs text-text-dim py-2">Loading tracks…</p>
  ) : (
    <ol className="-mx-4 md:mx-0">
      {tracks.map(t => {
        const playing = playingTrackName != null && t.name === playingTrackName
        return (
          <li
            key={t.service_id || t.track_number}
            aria-current={playing ? 'true' : undefined}
            className={`flex items-center gap-3 px-4 md:px-3 py-2 md:py-1.5 min-h-11 md:min-h-9 cursor-pointer border-t border-border first:border-t-0 md:rounded-md md:border-t-0 hover:bg-hover active:bg-selected${playing ? ' now-playing bg-now-playing' : ''}`}
            onClick={() => onPlayTrack(`spotify:track:${t.service_id}`)}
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
      className="album-page absolute inset-0 z-[50] bg-bg text-text flex flex-col overflow-hidden"
    >
      {/* Same top bar as the artist and label pages: Back, then the name. */}
      <div data-testid="album-page-bar" className="flex items-center gap-3 px-4 py-2 border-b border-border bg-surface flex-shrink-0">
        <button
          type="button"
          aria-label="Back"
          className="text-sm text-text-dim transition-colors duration-150 hover:text-text bg-transparent border-none cursor-pointer"
          onClick={onBack}
        >
          ← Back
        </button>
        <span className="text-base font-semibold flex-1 min-w-0 truncate">{album.name}</span>
      </div>
      <div data-testid="album-page-scroll" className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
      <div data-testid="album-page-content" className="max-w-[1200px] mx-auto px-4 md:px-6 lg:px-10 pt-3 lg:pt-6 pb-40 md:pb-8">
        {/*
          Header: art beside the title, artists and Play, which sit level
          with the art's bottom edge.
          Body: tracks, then About / Your library. From md (tablets and up) the details sit
          in a narrow column beside the tracks, and the page width is capped
          so durations stay close to the titles.
        */}
        <header data-testid="album-page-header" className="flex flex-row items-stretch gap-4 md:gap-6 lg:gap-8">
          {album.image_url
            ? <img src={album.image_url} alt={album.name} className="w-28 h-28 sm:w-36 sm:h-36 md:w-44 md:h-44 lg:w-52 lg:h-52 xl:w-56 xl:h-56 rounded-lg object-cover flex-shrink-0 shadow-lg" />
            : <div className="w-28 h-28 sm:w-36 sm:h-36 md:w-44 md:h-44 lg:w-52 lg:h-52 xl:w-56 xl:h-56 rounded-lg bg-surface-2 flex-shrink-0" />}
          <div className="flex flex-col justify-end min-w-0 flex-1">
            <div>
              <h2 className="text-xl md:text-3xl xl:text-4xl font-bold leading-tight text-text break-words">{album.name}</h2>
              <p className="text-sm md:text-base text-text-dim mt-1">
                <ArtistLinks artists={artistNames} onArtistClick={onArtistClick} />
              </p>
              <button
                type="button"
                onClick={() => onPlay(album.service_id)}
                className="mt-3 md:mt-4 inline-flex items-center justify-center gap-2 px-6 min-h-11 rounded-full border-none bg-accent text-bg font-semibold text-sm cursor-pointer hover:brightness-110 active:scale-95 transition"
              >
                <PlayIcon size={16} fill="currentColor" aria-hidden="true" />
                Play
              </button>
            </div>
          </div>
        </header>

        <div
          data-testid="album-page-body"
          className="flex flex-col gap-2 mt-6 md:grid md:grid-cols-[minmax(0,1fr)_260px] lg:grid-cols-[minmax(0,1fr)_300px] md:gap-x-10 lg:gap-x-12 md:items-start"
        >
          <section data-testid="album-page-tracks" className="min-w-0">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-text-dim mb-1">Tracks</h3>
            {trackList}
          </section>

            <div data-testid="album-page-details" className="md:[&>section:first-child>h3]:mt-0">
              <section>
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
              </section>

              <section>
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
              </section>
            </div>
        </div>
      </div>
      </div>
    </div>
  )
}
