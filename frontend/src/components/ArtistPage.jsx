import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import { useIsMobile } from '../hooks/useIsMobile'

export default function ArtistPage({
  group,
  imageUrl = null,
  listenCounts = {},
  onBack,
  onPlay,
  ...tableProps
}) {
  const isMobile = useIsMobile()
  const labels = [...new Set(group.albums.map(a => a.label).filter(Boolean))]
  return (
    <GroupPage
      title="Artist info"
      name={group.name}
      art={<ArtistProfileImage name={group.name} imageUrl={imageUrl} size={isMobile ? 224 : 292} />}
      related={{ label: labels.length === 1 ? 'Label' : 'Labels', names: labels }}
      metaTestId="artist-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}
