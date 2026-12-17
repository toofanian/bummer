import { albumArtProps } from '../../lib/albumArt'
import NoCover from '../ui/NoCover'
import ContextMenu from '../ContextMenu'
import { PauseIcon, PlayIcon, PersonIcon, RecordIcon, TagIcon } from '../icons'
import { RotationSymbol } from './RotationMenu'

/**
 * The long-press menu for an album tile (#348): the cover floating in the
 * middle, the title and artist under it, then a row of symbols for Play, Set
 * rotation, Tags, Go to artist and Go to label. Actions it can't do (no label,
 * no handler) are left out.
 */
export default function AlbumContextMenu({ album, playing = false, rotation = null, onPlay, onRotation, onTags, onArtist, onLabel, onClose }) {
  const artists = album.artists ?? []
  const items = [
    { key: 'play', label: playing ? 'Pause' : 'Play', icon: playing ? <PauseIcon size={22} /> : <PlayIcon size={22} />, run: () => onPlay?.(album) },
    onRotation && { key: 'rotation', label: 'Set rotation', icon: <RotationSymbol level={rotation ?? 'core'} size={24} />, run: () => onRotation(album) },
    onTags && { key: 'tags', label: 'Tags', icon: <TagIcon size={24} />, run: () => onTags(album) },
    ...artists.map(name => ({
      key: `artist-${name}`,
      label: artists.length > 1 ? `Go to ${name}` : 'Go to artist',
      icon: <PersonIcon size={24} />,
      run: () => onArtist?.(name, album),
    })),
    album.label && onLabel && { key: 'label', label: 'Go to label', icon: <RecordIcon size={24} />, run: () => onLabel(album.label, album) },
  ].filter(Boolean)

  return (
    <ContextMenu
      title={album.name}
      subtitle={artists.join(', ')}
      preview={album.image_url
        ? <img {...albumArtProps(album.image_url, 640)} alt="" className="w-full aspect-square object-cover block" />
        : <NoCover name={album.name} className="w-full aspect-square" />}
      items={items}
      onClose={onClose}
    />
  )
}
