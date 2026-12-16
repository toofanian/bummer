import { memo } from 'react'
import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import { useIsMobile } from '../hooks/useIsMobile'
import { groupByLabel } from '../lib/labels'

function ArtistPage({
  group,
  imageUrl = null,
  listenCounts = {},
  onBack,
  backLabel,
  onPlay,
  onLabelClick,
  labelAliases = {},
  ...tableProps
}) {
  const isMobile = useIsMobile()
  // Each label once, named as on the Labels list (#279).
  const labels = groupByLabel(group.albums, labelAliases)
    .filter(g => g.kind === 'label')
    .map(g => g.name)
  return (
    <GroupPage
      title="Artist info"
      name={group.name}
      art={<ArtistProfileImage name={group.name} imageUrl={imageUrl} size={isMobile ? 224 : 292} />}
      related={{ label: labels.length === 1 ? 'Label' : 'Labels', names: labels, onClick: onLabelClick }}
      metaTestId="artist-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      backLabel={backLabel}
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(ArtistPage)
