import { useMemo } from 'react'
import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import { useStoredState } from '../hooks/useStoredState'
import { artistStats, groupAlbumsByLabel } from '../lib/artists'
import { formatEra, groupAlbumsByArtist, groupAlbumsByYear, plural } from '../lib/libraryGroups'

const VIEW_KEY = 'bummer.artistPageView'
const VIEWS = [
  { value: 'timeline', label: 'Timeline' },
  { value: 'label', label: 'By label' },
  { value: 'all', label: 'All' },
]

export default function ArtistPage({
  group,
  imageUrl = null,
  aliases = {},
  listenCounts = {},
  onBack,
  onPlay,
  onMakeCollection,
  onOpenCollection,
  ...tableProps
}) {
  const [view, setView] = useStoredState(VIEW_KEY, v => VIEWS.some(x => x.value === v), 'timeline')

  const isSingletons = group.kind === 'singletons'
  const stats = useMemo(() => artistStats(group, listenCounts, aliases), [group, listenCounts, aliases])
  const era = formatEra(stats.eraStart, stats.eraEnd)
  const artistCount = useMemo(() => groupAlbumsByArtist(group.albums).length, [group.albums])

  const sections = useMemo(() => {
    if (view === 'all') return null
    if (view === 'timeline') {
      return groupAlbumsByYear(group.albums).map(s => ({ title: s.year, albums: s.albums }))
    }
    const byX = isSingletons ? groupAlbumsByArtist(group.albums) : groupAlbumsByLabel(group.albums, aliases)
    return byX.map(s => ({ title: s.name, albums: s.albums }))
  }, [view, group.albums, isSingletons, aliases])

  const views = isSingletons
    ? VIEWS.map(v => (v.value === 'label' ? { ...v, label: 'By artist' } : v))
    : VIEWS

  return (
    <GroupPage
      name={group.name}
      italic={isSingletons}
      art={isSingletons ? null : <ArtistProfileImage name={group.name} imageUrl={imageUrl} size={40} />}
      stats={[
        plural(stats.albums, 'album'),
        isSingletons ? plural(artistCount, 'artist') : plural(stats.labels, 'label'),
        era,
        plural(stats.plays, 'play'),
        !isSingletons && stats.topLabel && `Top label: ${stats.topLabel}`,
      ].filter(Boolean)}
      statsTestId="artist-stats"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      onMakeCollection={onMakeCollection}
      onOpenCollection={onOpenCollection}
      views={views}
      view={view}
      onViewChange={setView}
      viewsLabel="Artist page view"
      sections={sections}
      sectionTestId="artist-section-header"
      tableProps={tableProps}
    />
  )
}
