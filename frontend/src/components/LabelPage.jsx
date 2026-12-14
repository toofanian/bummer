import { useMemo } from 'react'
import GroupPage from './GroupPage'
import GroupActionsMenu from './GroupActionsMenu'
import CoverMosaic from './CoverMosaic'
import { useStoredState } from '../hooks/useStoredState'
import {
  labelStats,
  formatEra,
  groupAlbumsByArtist,
  groupAlbumsByYear,
} from '../lib/labels'
import { plural } from '../lib/libraryGroups'

const VIEW_KEY = 'bummer.labelPageView'
const VIEWS = [
  { value: 'artist', label: 'By artist' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'all', label: 'All' },
]

function groupAlbumsByRawLabel(albums) {
  const map = new Map()
  for (const a of albums) {
    const name = (a.label ?? '').trim().replace(/\s+/g, ' ') || 'Unknown'
    if (!map.has(name)) map.set(name, [])
    map.get(name).push(a)
  }
  return [...map.entries()]
    .map(([name, albums]) => ({ name, albums }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export default function LabelPage({
  group,
  allGroups,
  listenCounts = {},
  artistAliases = {},
  onBack,
  onPlay,
  onRename,
  onMerge,
  onUndoAlias,
  onMakeCollection,
  onOpenCollection,
  ...tableProps
}) {
  const [view, setView] = useStoredState(VIEW_KEY, v => VIEWS.some(x => x.value === v), 'artist')

  const isSingletons = group.kind === 'singletons'
  const stats = useMemo(() => labelStats(group, listenCounts, artistAliases), [group, listenCounts, artistAliases])
  const era = formatEra(stats.eraStart, stats.eraEnd)

  const sections = useMemo(() => {
    if (view === 'all') return null
    if (view === 'timeline') {
      return groupAlbumsByYear(group.albums).map(s => ({ title: s.year, albums: s.albums }))
    }
    const byX = isSingletons ? groupAlbumsByRawLabel(group.albums) : groupAlbumsByArtist(group.albums, artistAliases)
    return byX.map(s => ({ title: s.name, albums: s.albums }))
  }, [view, group.albums, isSingletons, artistAliases])

  const views = isSingletons
    ? VIEWS.map(v => (v.value === 'artist' ? { ...v, label: 'By label' } : v))
    : VIEWS

  return (
    <GroupPage
      name={group.name}
      italic={group.kind !== 'label'}
      art={(
        <div className="w-10 h-10 rounded overflow-hidden flex-shrink-0">
          <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
        </div>
      )}
      menu={group.kind === 'label' && (
        <GroupActionsMenu
          noun="label"
          group={group}
          allGroups={allGroups}
          onRename={onRename}
          onMerge={onMerge}
          onUndoAlias={onUndoAlias}
        />
      )}
      stats={[
        plural(stats.albums, 'album'),
        plural(stats.artists, 'artist'),
        era,
        plural(stats.plays, 'play'),
        stats.topArtist && `Top: ${stats.topArtist}`,
      ].filter(Boolean)}
      statsTestId="label-stats"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      onMakeCollection={onMakeCollection}
      onOpenCollection={onOpenCollection}
      views={views}
      view={view}
      onViewChange={setView}
      viewsLabel="Label page view"
      sections={sections}
      sectionTestId="label-section-header"
      tableProps={tableProps}
    />
  )
}
