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
    <ol className="-mx-4 md:-mx-6 lg:mx-0">
      {tracks.map(t => {
        const playing = playingTrackName != null && t.name === playingTrackName
        return (
          <li
            key={t.service_id || t.track_number}
            aria-current={playing ? 'true' : undefined}
            className={`flex items-center gap-3 px-4 md:px-6 lg:px-3 py-2 lg:py-1.5 min-h-11 lg:min-h-9 cursor-pointer border-t border-border first:border-t-0 lg:rounded-md lg:border-t-0 hover:bg-hover active:bg-selected${playing ? ' now-playing bg-now-playing' : ''}`}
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
      className="album-page absolute inset-0 z-[50] bg-bg text-text overflow-y-auto overflow-x-hidden overscroll-y-contain"
    >
      <div className="max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10 pt-2 pb-40 lg:pb-32">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 -ml-2 px-2 py-1.5 min-h-11 bg-transparent border-none text-text-dim hover:text-text cursor-pointer text-sm"
        >
          <ChevronLeftIcon size={18} aria-hidden="true" />
          Back
        </button>

        {/*
          Phones: one column (header with art beside the title, tracks,
          details); the art grows a step at sm and md.
          lg: two columns, header + details on the left, tracks on the right.
          2xl: three columns, header | tracks | details.
        */}
        <div
          data-testid="album-page-layout"
          className="flex flex-col gap-5 mt-1 lg:grid lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] 2xl:grid-cols-[400px_minmax(0,1fr)_320px] lg:gap-x-10 xl:gap-x-14 lg:items-start"
        >
          <div data-testid="album-page-side" className="contents lg:block lg:col-start-1 lg:row-start-1 2xl:contents">
            <div
              data-testid="album-page-header"
              className="order-1 2xl:col-start-1 2xl:row-start-1 flex flex-row items-end text-left gap-4 md:gap-6 lg:flex-col lg:items-stretch lg:gap-4"
            >
              {album.image_url
                ? <img src={album.image_url} alt={album.name} className="w-32 h-32 sm:w-40 sm:h-40 md:w-48 md:h-48 lg:w-full lg:h-auto lg:aspect-square rounded-lg object-cover flex-shrink-0 shadow-lg" />
                : <div className="w-32 h-32 sm:w-40 sm:h-40 md:w-48 md:h-48 lg:w-full lg:h-auto lg:aspect-square rounded-lg bg-surface-2 flex-shrink-0" />}
              <div className="min-w-0 w-full">
                <h2 className="text-xl md:text-2xl lg:text-xl font-bold leading-tight text-text break-words">{album.name}</h2>
                <p className="text-sm md:text-base lg:text-sm text-text-dim mt-1">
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

            <div data-testid="album-page-details" className="order-3 md:grid md:grid-cols-2 md:gap-x-8 lg:block lg:mt-2 2xl:mt-0 2xl:col-start-3 2xl:row-start-1">
              <section className="2xl:[&>h3]:mt-1">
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

          <section data-testid="album-page-tracks" className="order-2 lg:col-start-2 lg:row-start-1 min-w-0">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-text-dim mb-1 lg:mt-1">Tracks</h3>
            {trackList}
          </section>
        </div>
      </div>
    </div>
  )
}
