import GroupPage from './GroupPage'
import LabelActionsMenu from './LabelActionsMenu'
import CoverMosaic from './CoverMosaic'
import { artistNames } from '../lib/libraryGroups'

export default function LabelPage({
  group,
  allGroups,
  listenCounts = {},
  onBack,
  onPlay,
  onRename,
  onMerge,
  onUndoAlias,
  ...tableProps
}) {
  const artists = [...new Set(group.albums.flatMap(artistNames))]
  return (
    <GroupPage
      name={group.name}
      italic={group.kind !== 'label'}
      art={(
        <div className="w-56 h-56 md:w-full md:h-auto md:aspect-square rounded-[3px] overflow-hidden flex-shrink-0 shadow-lg">
          <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
        </div>
      )}
      menu={group.kind === 'label' && (
        <LabelActionsMenu
          group={group}
          allGroups={allGroups}
          onRename={onRename}
          onMerge={onMerge}
          onUndoAlias={onUndoAlias}
        />
      )}
      related={{ label: artists.length === 1 ? 'Artist' : 'Artists', names: artists }}
      metaTestId="label-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}
