import { memo } from 'react'
import NowPlayingBadge from './NowPlayingBadge'
import { albumArtProps } from '../lib/albumArt'

export function ArtistLinks({ artists, onArtistClick }) {
  if (!onArtistClick) return artists.join(', ')
  return artists.map((artist, i) => (
    <span key={artist}>
      {i > 0 && ', '}
      <span
        data-testid={`artist-link-${artist}`}
        className="cursor-pointer hover:underline"
        role="button"
        onClick={(e) => { e.stopPropagation(); onArtistClick(artist) }}
      >
        {artist}
      </span>
    </span>
  ))
}

const MobileAlbumCard = memo(function MobileAlbumCard({ album, isHighlighted, isPlaying, playbackPaused = false, playingTrackName, onPlay, dragHandleProps, sortableRef, sortableStyle, isSelected, onToggleSelect, collectionCount, onArtistClick, onOpenAlbum }) {
  return (
    <div ref={sortableRef} style={sortableStyle}>
      <div
        id={`row-album-${album.service_id}`}
        data-testid={`album-card-${album.service_id}`}
        className={`album-card flex items-center gap-3 px-4 py-2.5 border-b border-border cursor-pointer transition-colors duration-100 min-h-16 active:bg-selected${isPlaying ? ' now-playing bg-now-playing shadow-[inset_3px_0_0_var(--color-accent)]' : ''}${isHighlighted ? ' focus-highlight' : ''}`}
        onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else if (onPlay) onPlay(album.service_id) }}
      >
        {dragHandleProps && (
          <button
            aria-label="Drag to reorder"
            className="drag-handle tap-target bg-transparent border-none text-text-dim cursor-grab p-1 text-lg flex-shrink-0 touch-none"
            onClick={(e) => e.stopPropagation()}
            {...dragHandleProps}
          >⠿</button>
        )}
        <div className={`relative flex-shrink-0 w-11 h-11 rounded${isPlaying ? ' now-playing-art' : ''}`}>
          {album.image_url
            ? <img {...albumArtProps(album.image_url, 44)} loading="lazy" decoding="async" alt={album.name} width={44} height={44} className="w-11 h-11 rounded object-cover flex-shrink-0" />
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
        {onToggleSelect && (
          <button
            className={`tap-target flex-shrink-0 bg-transparent border cursor-pointer w-[22px] h-[22px] rounded-full text-xs font-semibold flex items-center justify-center p-0${isSelected ? ' text-accent border-accent bg-surface-2' : collectionCount > 0 ? ' bg-surface-2 border-accent text-accent' : ' border-transparent text-text-dim'}`}
            aria-label={isSelected ? 'Selected' : collectionCount > 0 ? `${collectionCount} collections` : 'Add to collection'}
            onClick={(e) => { e.stopPropagation(); onToggleSelect(album.service_id) }}
          >
            {isSelected ? '✓' : collectionCount > 0 ? collectionCount : '+'}
          </button>
        )}
      </div>
    </div>
  )
})

export default MobileAlbumCard
