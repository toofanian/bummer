import { albumArt } from '../lib/albumArt'
import { TrackRowsSkeleton } from './ui/Skeleton'
import { useEffect, useRef, useState } from 'react'
import { isPlayingTrack } from '../lib/nowPlaying'
import { PlayIcon } from 'lucide-react'
import PageBar from './PageBar'
import { LinkIcon, CheckIcon, PlayIcon as PlayMark, PlusIcon, TagIcon } from './icons'
import { useIsMobile } from '../hooks/useIsMobile'
import { ArtistLinks } from './MobileAlbumCard'
import NameLinks, { LINK_CLASS } from './NameLinks'
import { splitLabels } from '../lib/labels'
import { ROTATION_LEVELS } from '../lib/rotation'
import { RotationSymbol, RotationChooser, NoRotationSymbol } from './library/RotationMenu'
import { formatReleaseDate, formatAlbumType, totalDurationMs, formatTotalLength } from '../utils/albumDetails'

function formatDay(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

const SERVICE_NAMES = {
  spotify: 'Spotify',
  apple_music: 'Apple Music',
  bandcamp: 'Bandcamp',
  youtube_music: 'YouTube Music',
  youtube: 'YouTube',
  tidal: 'Tidal',
  deezer: 'Deezer',
}

function Row({ label, children, testId }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-20 flex-shrink-0 text-text-dim">{label}</dt>
      <dd className="flex-1 min-w-0 text-text" data-testid={testId}>{children}</dd>
    </div>
  )
}

// Core / High / Low / Niche (#312, #362). Tapping the chosen level clears it.
function RotationSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Rotation" className="flex w-full md:max-w-max rounded border border-border overflow-hidden">
      {ROTATION_LEVELS.map((l, i) => {
        const on = value === l.value
        return (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={`flex-1 min-w-0 min-h-9 md:min-h-7 px-1.5 py-1 inline-flex items-center justify-center gap-1 whitespace-nowrap text-xs [&_svg]:flex-shrink-0 font-semibold rounded-none border-0 ${i > 0 ? 'border-l border-solid border-border' : ''} ${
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

// Copy link (#393): a small grey chain beside the About heading. A copy that
// worked fills it with amber, which then fades back; no pop-up.
function CopyLinkButton({ onCopy }) {
  const [copied, setCopied] = useState(0)
  return (
    <button
      type="button"
      aria-label="Copy link"
      title="Copy link"
      onClick={async () => { if (await onCopy()) setCopied(n => n + 1) }}
      className="tap-target mt-7 mb-1.5 -mr-1 flex items-center justify-center w-7 h-7 p-0 bg-transparent border-none text-text-dim hover:text-text hover:bg-transparent cursor-pointer"
    >
      <LinkIcon size={17} fill={copied} />
    </button>
  )
}

// Phone (#406): once the big header (cover, title, artist, Play) scrolls off
// the top, a slim strip with the same four things slides down under the bar
// and stays there. It sits outside the scroll pane, like the bar (#291).
// Its contents mount the first time it shows, then stay for the fade out.
function CompactHeader({ album, artistNames, shown, onPlay, onArtistClick }) {
  const [mounted, setMounted] = useState(false)
  if (shown && !mounted) setMounted(true)
  return (
    <div
      data-testid="album-compact-header"
      aria-hidden={shown ? undefined : 'true'}
      inert={!shown}
      className={`md:hidden absolute top-0 inset-x-0 z-[4] flex items-center gap-3 h-14 px-4 bg-bar border-b border-border transition-[opacity,transform] duration-200 ease-out ${
        shown ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
      }`}
    >
      {mounted && (<>
      {album.image_url
        ? <img src={albumArt(album.image_url, 640)} alt="" className="w-10 h-10 rounded-[2px] object-cover flex-shrink-0" />
        : <div className="w-10 h-10 rounded-[2px] flex-shrink-0 bg-surface-2" />}
      <div className="flex-1 min-w-0">
        <div className="font-display text-[15px] uppercase tracking-[0.02em] leading-tight text-text truncate">{album.name}</div>
        <div className="text-xs text-text-dim truncate">
          <ArtistLinks artists={artistNames} onArtistClick={onArtistClick} linkClassName={LINK_CLASS} />
        </div>
      </div>
      <button
        type="button"
        aria-label="Play"
        onClick={() => onPlay(album.service_id)}
        className="flex-shrink-0 flex items-center justify-center w-10 h-10 p-0 rounded-full border-none bg-accent text-on-accent cursor-pointer hover:brightness-110 active:scale-95 transition"
      >
        <PlayIcon size={16} fill="currentColor" aria-hidden="true" />
      </button>
      </>)}
    </div>
  )
}

// One round mark beside Play (#472). Done: full colour with a small check
// bubble at its bottom right. Not done: faint, no bubble.
function Mark({ name, on, label, onClick, children }) {
  const cls = `relative flex-shrink-0 w-11 h-11 p-0 rounded-full flex items-center justify-center border border-border ${
    on ? 'bg-surface-2 text-text' : 'bg-transparent text-text-dim [&>svg]:opacity-35'
  }`
  const check = on && (
    <span data-testid="mark-check" aria-hidden="true"
      className="absolute -right-0.5 -bottom-0.5 w-4 h-4 rounded-full bg-accent text-on-accent flex items-center justify-center ring-2 ring-bg">
      <CheckIcon size={9} />
    </span>
  )
  if (!onClick) {
    return <span role="img" aria-label={label} data-mark={name} data-on={on ? 'true' : 'false'} className={cls}>{children}{check}</span>
  }
  return (
    <button type="button" aria-label={label} title={label} data-mark={name} data-on={on ? 'true' : 'false'}
      onClick={e => onClick(e.currentTarget)}
      className={`${cls} cursor-pointer hover:border-accent active:scale-90 active:text-accent active:[&>svg]:opacity-100 transition-transform`}>
      {children}{check}
    </button>
  )
}

const LEVEL_WORD = Object.fromEntries(ROTATION_LEVELS.map(l => [l.value, l.label]))

function SectionTitle({ id, children }) {
  return <h3 id={id} className="text-[15px] font-semibold text-text mt-7 mb-1.5">{children}</h3>
}

// An outlined pill, the same shape as Play and Add to library; the first tap
// splits it into a red Remove and Keep in place.
const PILL = 'inline-flex items-center justify-center gap-2 px-5 min-h-11 rounded-full text-sm font-semibold cursor-pointer active:scale-95 transition'
function MinusIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M5 12h14" />
    </svg>
  )
}
function RemoveFromLibrary({ onRemove }) {
  const [asking, setAsking] = useState(false)
  return (
    <div className="mt-5 flex gap-2">
      {asking ? (
        <>
          <button type="button" className={`${PILL} flex-1 md:flex-none border-none bg-red-600 text-white hover:brightness-110`} onClick={onRemove}>Remove</button>
          <button type="button" className={`${PILL} flex-1 md:flex-none border border-solid border-border bg-transparent text-text hover:bg-hover`} onClick={() => setAsking(false)}>Keep</button>
        </>
      ) : (
        <button type="button" className={`${PILL} w-full md:w-auto border border-solid border-border bg-transparent text-text-dim hover:bg-hover hover:text-text`} onClick={() => setAsking(true)}>
          <MinusIcon size={16} />Remove from library
        </button>
      )}
    </div>
  )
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
  onCopyLink,
  onEditTags,
  // A catalogue album that isn't saved (#365): Add to library instead of
  // the library details.
  inLibrary = true,
  onAddToLibrary,
  adding = false,
  // Takes the album out of the library, and out of Spotify (#397).
  onRemoveFromLibrary,
  // Where the album can be heard, from MusicBrainz (#397): [{ service, url }].
  links = [],
  listenCount = null,
  // The genres and decade the Library filter files the album under (#498).
  genres = [],
  decade = null,
}) {
  const artistNames = (album.artists || []).map(a => (typeof a === 'string' ? a : a.name))
  const released = formatReleaseDate(album.release_date, album.release_date_precision)
  const type = formatAlbumType(album.album_type)
  const trackCount = album.total_tracks ?? tracks?.length
  const length = formatTotalLength(totalDurationMs(tracks))
  const added = formatDay(album.added_at)
  const lastPlayed = formatDay(stats?.last_played_at)
  const plays = stats?.play_count ?? listenCount ?? 0
  const tagCount = collections.length
  const isMobile = useIsMobile()
  const [rotationAnchor, setRotationAnchor] = useState(null)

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

  // The strip shows as the big Play button starts crossing the top of the
  // scroll pane, not after the whole header has gone.
  const scrollRef = useRef(null)
  const playRef = useRef(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const pane = scrollRef.current
    function check() {
      const play = playRef.current
      if (!play) return
      const past = pane.scrollTop > 0 && play.getBoundingClientRect().top <= pane.getBoundingClientRect().top
      setCompact(past)
    }
    pane.addEventListener('scroll', check, { passive: true })
    return () => pane.removeEventListener('scroll', check)
  }, [])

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
      <div className="relative flex-1 min-h-0 flex flex-col">
      <CompactHeader album={album} artistNames={artistNames} shown={compact} onPlay={onPlay} onArtistClick={onArtistClick} />
      <div ref={scrollRef} data-testid="album-page-scroll" data-nav-scroll="album" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain md:overflow-hidden md:flex md:flex-col">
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
                <div className="mt-4 flex items-center gap-2">
                <button
                  ref={playRef}
                  type="button"
                  onClick={() => onPlay(album.service_id)}
                  className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-6 min-h-11 rounded-full border-none bg-accent text-on-accent font-semibold text-sm cursor-pointer hover:brightness-110 active:scale-95 transition"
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
                {inLibrary && (<>
                <Mark name="played" on={plays > 0} label={plays > 0 ? `${plays} ${plays === 1 ? 'play' : 'plays'}` : 'Not played'}>
                  <PlayMark size={15} />
                </Mark>
                <Mark name="rotation" on={!!rotation} label={rotation ? `Rotation: ${LEVEL_WORD[rotation] ?? rotation}` : 'No rotation'}
                  onClick={onSetRotation ? el => setRotationAnchor(el.getBoundingClientRect()) : undefined}>
                  {rotation ? <RotationSymbol level={rotation} size={18} /> : <NoRotationSymbol size={18} />}
                </Mark>
                <Mark name="tagged" on={tagCount > 0} label={tagCount > 0 ? `${tagCount} ${tagCount === 1 ? 'tag' : 'tags'}` : 'No tags'}
                  onClick={onEditTags ? el => onEditTags(album, el) : undefined}>
                  <TagIcon size={17} />
                </Mark>
                </>)}
                </div>
              </div>
            </div>

            <div data-testid="album-page-details" className="order-3 px-5 md:px-0 pb-40 md:pb-0">
              <section>
                {onCopyLink ? (
                  <div className="flex items-center justify-between">
                    <SectionTitle>About</SectionTitle>
                    <CopyLinkButton onCopy={() => onCopyLink(album)} />
                  </div>
                ) : <SectionTitle>About</SectionTitle>}
                <dl>
                  {released && <Row label="Released">{released}</Row>}
                  {album.label && <Row label="Label"><NameLinks names={splitLabels(album.label)} onClick={onLabelClick} /></Row>}
                  {type && <Row label="Type">{type}</Row>}
                  {links.length > 0 && (
                    <Row label="Open in" testId="album-open-in">
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {links.map(l => (
                          <a key={l.service} href={l.url} target="_blank" rel="noopener noreferrer" className="text-text underline decoration-border underline-offset-2 hover:decoration-text">
                            {SERVICE_NAMES[l.service] ?? l.service}
                          </a>
                        ))}
                      </span>
                    </Row>
                  )}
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

              {inLibrary && <section aria-labelledby="album-organized-title">
                <SectionTitle id="album-organized-title">Your library</SectionTitle>
                <dl>
                  {onSetRotation && (
                    <Row label="Rotation">
                      <RotationSwitch value={rotation} onChange={level => onSetRotation(album.service_id, level)} />
                    </Row>
                  )}
                  {(collections.length > 0 || onEditTags) && (
                    <Row label="Tags">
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
                        {/* Opens the same tag sheet as the album tile's menu (#407). */}
                        {onEditTags && (
                          <button
                            type="button"
                            aria-label="Add tags"
                            title="Add tags"
                            className="tap-target inline-flex items-center justify-center w-7 min-h-[26px] p-0 bg-transparent border-none text-text-dim cursor-pointer hover:bg-transparent hover:text-text"
                            onClick={e => onEditTags(album, e.currentTarget)}
                          >
                            <span data-placeholder="tag" className="flex opacity-40"><TagIcon size={16} /></span>
                          </button>
                        )}
                      </div>
                    </Row>
                  )}
                  {genres.length > 0 && <Row label="Genre" testId="album-genres">{genres.join(', ')}</Row>}
                  {decade != null && <Row label="Decade" testId="album-decade">{decade}s</Row>}
                </dl>
              </section>}

              {inLibrary && (added || stats) && <section aria-labelledby="album-history-title">
                <SectionTitle id="album-history-title">History</SectionTitle>
                <dl>
                  {added && <Row label="Added">{added}</Row>}
                  {stats && (
                    <Row label="Plays" testId="album-plays">
                      {stats.play_count}{lastPlayed ? ` · last ${lastPlayed}` : ''}
                    </Row>
                  )}
                </dl>
              </section>}

              {inLibrary && onRemoveFromLibrary && <RemoveFromLibrary onRemove={() => onRemoveFromLibrary(album)} />}
            </div>
          </aside>

          {/* Phone: pt-8 leaves room under Play so the pinned strip (#406) is in before track 1 reaches it. */}
          <section data-testid="album-page-tracks" data-nav-scroll="album-tracks" aria-label="Tracks" className="order-2 min-w-0 px-2 md:px-6 pt-8 md:pt-5 md:pb-8 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
            <div className="max-w-[760px]">
              {trackList}
            </div>
          </section>
        </div>
      </div>
      </div>
      {rotationAnchor && (
        <RotationChooser isMobile={isMobile} album={album} anchor={rotationAnchor} value={rotation}
          onPick={level => onSetRotation(album.service_id, level)} onClose={() => setRotationAnchor(null)} />
      )}
    </div>
  )
}
