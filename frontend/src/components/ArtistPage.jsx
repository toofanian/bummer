import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'

export default function ArtistPage({
  group,
  imageUrl = null,
  listenCounts = {},
  onBack,
  onPlay,
  ...tableProps
}) {
  return (
    <GroupPage
      name={group.name}
      art={<ArtistProfileImage name={group.name} imageUrl={imageUrl} size={40} />}
      metaTestId="artist-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}
