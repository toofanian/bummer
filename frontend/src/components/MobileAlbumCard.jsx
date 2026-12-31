import { memo } from 'react'
import { useLongPress } from '../hooks/useLongPress'
import NowPlayingBadge from './NowPlayingBadge'
import { albumArtProps, decodeAhead } from '../lib/albumArt'
import { TagBadge } from './library/LibraryAlbumList'

export function ArtistLinks({ artists, onArtistClick, linkClassName = 'cursor-pointer hover:underline' }) {
  if (!onArtistClick) return artists.join(', ')
  return artists.map((artist, i) => (
    <span key={artist}>
      {i > 0 && ', '}
      <span
        data-testid={`artist-link-${artist}`}
        className={linkClassName}
        role="button"
        onClick={(e) => { e.stopPropagation(); onArtistClick(artist) }}
      >
        {artist}
      </span>
    </span>
  ))
}

const MobileAlbumCard = memo(function MobileAlbumCard({ album, isHighlighted, isPlaying, playbackPaused = false, playingTrackName, onPlay, onEditTags, collectionCount, onArtistClick, onOpenAlbum, onAlbumMenu }) {
  // Long press opens the album menu (#348).
  const press = useLongPress(onAlbumMenu ? el => onAlbumMenu(album, el) : undefined)
  return (
    <div>
      <div
        {...press}
        id={`row-album-${album.service_id}`}
        data-testid={`album-card-${album.service_id}`}
        className={`album-card flex items-center gap-3 select-none [-webkit-touch-callout:none] px-4 py-2.5 border-b border-border cursor-pointer transition-colors duration-100 min-h-16 [&:active:not(:has(button:active))]:bg-selected${isPlaying ? ' now-playing bg-now-playing shadow-[inset_3px_0_0_var(--color-accent)]' : ''}${isHighlighted ? ' focus-highlight' : ''}`}
        onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else if (onPlay) onPlay(album.service_id) }}
      >
        <div data-tile-cover className={`relative flex-shrink-0 w-11 h-11 rounded${isPlaying ? ' now-playing-art' : ''}`}>
          {album.image_url
            ? <img ref={decodeAhead} {...albumArtProps(album.image_url, 44, 300)} alt={album.name} width={44} height={44} className="bg-surface-2 w-11 h-11 rounded object-cover flex-shrink-0" />
            : <div className="w-11 h-11 rounded bg-surface-2" />
          }
          {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-0.5 right-0.5 scale-75 origin-bottom-right" />}
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className={`text-sm font-semibold truncate${isPlaying ? ' text-accent' : ' text-text'}`}>{album.name}</span>
          <span className="text-xs text-text-dim truncate"><ArtistLinks artists={album.artists} onArtistClick={onArtistClick} /></span>
          {isPlaying && playingTrackName && (
            <span className="text-[11px] leading-tight text-text-dim truncate" data-testid="now-playing-track">{playingTrackName}</span>
          )}
        </div>
        {onEditTags && (
          <TagBadge album={album} count={collectionCount} onEditTags={onEditTags} className="flex-shrink-0" />
        )}
      </div>
    </div>
  )
})

export default MobileAlbumCard
