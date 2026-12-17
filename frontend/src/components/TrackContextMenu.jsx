import ContextMenu from './ContextMenu'
import { PersonIcon, PlayIcon } from './icons'

const artistName = a => (typeof a === 'string' ? a : a?.name)

/**
 * The long-press menu for a track row (#348): the row lifts and Play from
 * here and Go to artist open next to it. Only artists with a page in the
 * library are offered (`isLibraryArtist`, when given).
 */
export default function TrackContextMenu({ track, rect, isLibraryArtist, onPlay, onArtist, onClose }) {
  const all = (track.artists ?? []).map(artistName).filter(Boolean)
  const linked = onArtist ? all.filter(n => !isLibraryArtist || isLibraryArtist(n)) : []
  const items = [
    { key: 'play', label: 'Play from here', icon: <PlayIcon size={15} />, run: () => onPlay(track) },
    ...linked.map(name => ({
      key: `artist-${name}`,
      label: linked.length > 1 ? `Go to ${name}` : 'Go to artist',
      icon: <PersonIcon size={17} />,
      run: () => onArtist(name),
    })),
  ]
  return (
    <ContextMenu
      title={track.name}
      subtitle={all.join(', ')}
      rect={rect}
      previewClassName="rounded-md"
      preview={(
        <div className="w-full h-full flex items-center gap-3 px-3 bg-surface-2 text-text">
          {track.track_number != null && <span className="text-xs text-text-dim w-5 text-right tabular-nums">{track.track_number}</span>}
          <span className="text-sm flex-1 min-w-0 truncate">{track.name}</span>
          {track.duration && <span className="text-xs text-text-dim tabular-nums">{track.duration}</span>}
        </div>
      )}
      items={items}
      onClose={onClose}
    />
  )
}
