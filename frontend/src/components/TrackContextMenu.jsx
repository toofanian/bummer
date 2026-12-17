import ContextMenu from './ContextMenu'
import { PersonIcon, PlayIcon } from './icons'

const artistName = a => (typeof a === 'string' ? a : a?.name)

/**
 * The long-press menu for a track row (#348): a centred card with the
 * track's name and artists, then Play from here and Go to artist. Only artists with a page in the
 * library are offered (`isLibraryArtist`, when given).
 */
export default function TrackContextMenu({ track, isLibraryArtist, onPlay, onArtist, onClose }) {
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
      items={items}
      onClose={onClose}
    />
  )
}
