import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import { useIsMobile } from '../hooks/useIsMobile'
import { groupByLabel } from '../lib/labels'

export default function ArtistPage({
  group,
  imageUrl = null,
  listenCounts = {},
  onBack,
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
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}
