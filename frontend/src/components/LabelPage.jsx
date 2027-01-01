import { memo, useCallback } from 'react'
import { useCatalog } from './catalog/CatalogContext'
import GroupPage from './GroupPage'
import CoverMosaic from './CoverMosaic'
import LabelLogo from './LabelLogo'
import { artistNames } from '../lib/libraryGroups'

function LabelPage({
  group,
  logo = null,
  logoPending = false,
  listenCounts = {},
  onBack,
  backLabel,
  onPlay,
  ...tableProps
}) {
  const artists = [...new Set(group.albums.flatMap(artistNames))]
  const catalog = useCatalog()?.catalog
  const name = group.name
  // Only a real label can be looked up (not "Self-released" or "Unknown").
  const searchable = !!catalog && group.kind === 'label'
  // The library's artists on the label tell apart labels that share its
  // name (#562). Joined, so a new array each render doesn't reload.
  const artistsKey = artists.join('\n')
  const load = useCallback(
    () => catalog.label(name, { artists: artistsKey ? artistsKey.split('\n') : [] }),
    [catalog, name, artistsKey],
  )
  // Drawn big in the header and small in the phone's pinned strip (#565).
  const picture = (
    logo
      ? <LabelLogo logo={logo} />
      : logoPending
        // Not known yet: blank, so the mosaic doesn't show and get swapped (#425).
        ? <div data-testid="label-logo-pending" className="album-cover bg-surface-2 w-full h-full aspect-square" />
        : <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
  )
  return (
    <GroupPage
      title="Label info"
      name={group.name}
      italic={group.kind !== 'label'}
      art={(
        <div className="w-56 h-56 md:w-full md:h-auto md:aspect-square rounded-[3px] overflow-hidden flex-shrink-0 shadow-lg">
          {picture}
        </div>
      )}
      thumb={<div className="w-10 h-10 rounded-[2px] overflow-hidden flex-shrink-0">{picture}</div>}
      related={{ label: artists.length === 1 ? 'Artist' : 'Artists', names: artists, onClick: tableProps.onArtistClick }}
      metaTestId="label-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      backLabel={backLabel}
      onPlay={onPlay}
      tableProps={tableProps}
      spotify={searchable ? { load, showArtist: true, emptyText: 'No albums listed for this label.' } : null}
    />
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(LabelPage)
