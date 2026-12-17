import { albumArtProps } from '../../lib/albumArt'
import NoCover from '../ui/NoCover'
import ContextMenu from '../ContextMenu'
import { PauseIcon, PlayIcon, PersonIcon, RecordIcon, TagIcon } from '../icons'
import { RotationSymbol } from './RotationMenu'

/**
 * The long-press menu for an album tile (#348): the cover lifts and Play,
 * Set rotation, Tags, Go to artist and Go to label open next to it. Actions
 * it can't do (no label, no handler) are left out.
 */
export default function AlbumContextMenu({ album, rect, playing = false, rotation = null, onPlay, onRotation, onTags, onArtist, onLabel, onClose }) {
  const artists = album.artists ?? []
  const items = [
    { key: 'play', label: playing ? 'Pause' : 'Play', icon: playing ? <PauseIcon size={15} /> : <PlayIcon size={15} />, run: () => onPlay?.(album) },
    onRotation && { key: 'rotation', label: 'Set rotation', icon: <RotationSymbol level={rotation ?? 'core'} size={17} />, run: () => onRotation(album) },
    onTags && { key: 'tags', label: 'Tags', icon: <TagIcon size={17} />, run: () => onTags(album) },
    ...artists.map(name => ({
      key: `artist-${name}`,
      label: artists.length > 1 ? `Go to ${name}` : 'Go to artist',
      icon: <PersonIcon size={17} />,
      run: () => onArtist?.(name, album),
    })),
    album.label && onLabel && { key: 'label', label: 'Go to label', icon: <RecordIcon size={17} />, run: () => onLabel(album.label, album) },
  ].filter(Boolean)

  return (
    <ContextMenu
      title={album.name}
      subtitle={artists.join(', ')}
      rect={rect}
      previewClassName="rounded-md"
      preview={album.image_url
        ? <img {...albumArtProps(album.image_url, Math.round(rect.width) || 300)} alt="" className="w-full h-full object-cover block" />
        : <NoCover name={album.name} className="w-full h-full" />}
      items={items}
      onClose={onClose}
    />
  )
}
