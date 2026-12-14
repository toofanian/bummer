import { useMemo } from 'react'
import GroupPage from './GroupPage'
import ArtistProfileImage from './ArtistProfileImage'
import GroupActionsMenu from './GroupActionsMenu'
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
  allGroups = [],
  imageUrl = null,
  labelAliases = {},
  artistAliases = {},
  listenCounts = {},
  onBack,
  onPlay,
  onRename,
  onMerge,
  onUndoAlias,
  onMakeCollection,
  onOpenCollection,
  ...tableProps
}) {
  const [view, setView] = useStoredState(VIEW_KEY, v => VIEWS.some(x => x.value === v), 'timeline')

  const isSingletons = group.kind === 'singletons'
  const stats = useMemo(() => artistStats(group, listenCounts, labelAliases), [group, listenCounts, labelAliases])
  const era = formatEra(stats.eraStart, stats.eraEnd)
  const artistCount = useMemo(() => groupAlbumsByArtist(group.albums, artistAliases).length, [group.albums, artistAliases])

  const sections = useMemo(() => {
    if (view === 'all') return null
    if (view === 'timeline') {
      return groupAlbumsByYear(group.albums).map(s => ({ title: s.year, albums: s.albums }))
    }
    const byX = isSingletons ? groupAlbumsByArtist(group.albums, artistAliases) : groupAlbumsByLabel(group.albums, labelAliases)
    return byX.map(s => ({ title: s.name, albums: s.albums }))
  }, [view, group.albums, isSingletons, labelAliases, artistAliases])

  const views = isSingletons
    ? VIEWS.map(v => (v.value === 'label' ? { ...v, label: 'By artist' } : v))
    : VIEWS

  return (
    <GroupPage
      name={group.name}
      italic={isSingletons}
      art={isSingletons ? null : <ArtistProfileImage name={group.name} imageUrl={imageUrl} size={40} />}
      menu={group.kind === 'artist' && (
        <GroupActionsMenu
          noun="artist"
          group={group}
          allGroups={allGroups}
          onRename={onRename}
          onMerge={onMerge}
          onUndoAlias={onUndoAlias}
        />
      )}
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
