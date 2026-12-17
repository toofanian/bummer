import { useCallback, useState } from 'react'
import TrackContextMenu from '../components/TrackContextMenu'
import { useLongPress } from './useLongPress'
import { rectOf } from '../lib/rect'

/**
 * Long press on any row of a track list (#348). Spread `press` on the list
 * and give each row `data-track-index`; render `menu`.
 */
export function useTrackMenu({ tracks, onPlay, onArtist, isLibraryArtist }) {
  const [open, setOpen] = useState(null) // { track, rect }
  const onLongPress = useCallback((_list, target) => {
    const row = target?.closest?.('[data-track-index]')
    const track = row && tracks?.[Number(row.getAttribute('data-track-index'))]
    if (track) setOpen({ track, rect: rectOf(row) })
  }, [tracks])
  const press = useLongPress(onPlay ? onLongPress : undefined)
  const close = useCallback(() => setOpen(null), [])
  const menu = open && (
    <TrackContextMenu
      track={open.track}
      rect={open.rect}
      isLibraryArtist={isLibraryArtist}
      onPlay={onPlay}
      onArtist={onArtist}
      onClose={close}
    />
  )
  return { press, menu }
}
