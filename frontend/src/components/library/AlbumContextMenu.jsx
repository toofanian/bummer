import { useEffect, useState } from 'react'
import { albumArtProps } from '../../lib/albumArt'
import NoCover from '../ui/NoCover'
import ContextMenu from '../ContextMenu'
import { LinkIcon, PauseIcon, PlayIcon, PersonIcon, RecordIcon, TagIcon, TrashIcon } from '../icons'
import { RotationSymbol } from './RotationMenu'

// How long the menu stays after a copy: the chain's fill, mostly (.link-trace).
const COPIED_CLOSE_MS = 1000

/**
 * The long-press menu for an album tile (#348): the cover floating in the
 * middle, the title and artist under it, then a row of symbols for Play, Set
 * rotation, Tags, Go to artist, Go to label, Copy link (#393) and Remove
 * from library (#397; it swaps the row for its name, so it takes a second
 * tap). Actions it can't do (no label, no handler) are left out.
 */
export default function AlbumContextMenu({ album, origin = null, returnFocus = null, playing = false, rotation = null, onPlay, onRotation, onTags, onArtist, onLabel, onCopyLink, onRemove, onClose }) {
  const artists = album.artists ?? []
  // Copy link (#393): once copied, the chain fills with amber, then the menu
  // closes; a failed copy closes straight away (its notice says why).
  const [copied, setCopied] = useState(0)
  const [closeAfterFill, setCloseAfterFill] = useState(null)
  useEffect(() => {
    if (!closeAfterFill) return
    const t = setTimeout(closeAfterFill, COPIED_CLOSE_MS)
    return () => clearTimeout(t)
  }, [closeAfterFill])
  async function copyLink(close) {
    if (!(await onCopyLink(album))) return close()
    setCopied(n => n + 1)
    setCloseAfterFill(() => close)
  }
  const items = [
    { key: 'play', label: playing ? 'Pause' : 'Play', icon: playing ? <PauseIcon size={22} /> : <PlayIcon size={22} />, run: () => onPlay?.(album) },
    onRotation && { key: 'rotation', label: 'Set rotation', icon: <RotationSymbol level={rotation ?? 'core'} size={24} />, run: () => onRotation(album) },
    onTags && { key: 'tags', label: 'Tags', icon: <TagIcon size={24} />, run: () => onTags(album) },
    // One symbol however many artists: with several, it offers each by name.
    artists.length > 0 && {
      key: 'artist',
      label: 'Go to artist',
      icon: <PersonIcon size={24} />,
      ...(artists.length > 1
        ? { choices: artists.map(name => ({ key: name, label: name, run: () => onArtist?.(name, album) })) }
        : { run: () => onArtist?.(artists[0], album) }),
    },
    album.label && onLabel && { key: 'label', label: 'Go to label', icon: <RecordIcon size={24} />, run: () => onLabel(album.label, album) },
    onCopyLink && { key: 'link', label: 'Copy link', icon: <LinkIcon size={24} fill={copied} />, keepOpen: true, run: copyLink },
    onRemove && {
      key: 'remove',
      label: 'Remove from library',
      icon: <TrashIcon size={22} />,
      choices: [{ key: 'remove', label: 'Remove from library', run: () => onRemove(album) }],
    },
  ].filter(Boolean)

  return (
    <ContextMenu
      title={album.name}
      subtitle={artists.join(', ')}
      preview={album.image_url
        // The tile's own (already loaded) size shows behind while the large one loads.
        ? <img {...albumArtProps(album.image_url, 640)} alt="" className="w-full aspect-square object-cover block bg-cover" style={{ backgroundImage: `url("${albumArtProps(album.image_url, 300, 300).src}")` }} />
        : <NoCover name={album.name} className="w-full aspect-square" />}
      origin={origin}
      returnFocus={returnFocus}
      items={items}
      onClose={onClose}
    />
  )
}
