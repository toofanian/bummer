import { memo, useCallback } from 'react'
import { useCatalog } from './catalog/CatalogContext'
import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import { useIsMobile } from '../hooks/useIsMobile'
import { groupByLabel } from '../lib/labels'

function ArtistPage({
  group,
  imageUrl = null,
  artistId = null,
  listenCounts = {},
  onBack,
  backLabel,
  onPlay,
  onLabelClick,
  labelAliases = {},
  ...tableProps
}) {
  const isMobile = useIsMobile()
  const catalog = useCatalog()?.catalog
  const name = group.name
  const load = useCallback(() => catalog.artist({ id: artistId, name }), [catalog, artistId, name])
  // Each label once, named as on the Labels list (#279).
  const labels = groupByLabel(group.albums, labelAliases)
    .filter(g => g.kind === 'label')
    .map(g => g.name)
  return (
    <GroupPage
      title="Artist info"
      name={group.name}
      art={<ArtistProfileImage name={group.name} imageUrl={imageUrl} size={isMobile ? 224 : 292} />}
      thumb={<ArtistProfileImage name={group.name} imageUrl={imageUrl} size={40} />}
      related={{ label: labels.length === 1 ? 'Label' : 'Labels', names: labels, onClick: onLabelClick }}
      metaTestId="artist-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      backLabel={backLabel}
      onPlay={onPlay}
      tableProps={tableProps}
      spotify={catalog ? { load, emptyText: 'No albums found for this artist.' } : null}
    />
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(ArtistPage)
