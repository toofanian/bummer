import GroupPage from './GroupPage'
import LabelActionsMenu from './LabelActionsMenu'
import CoverMosaic from './CoverMosaic'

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
        <LabelActionsMenu
          group={group}
          allGroups={allGroups}
          onRename={onRename}
          onMerge={onMerge}
          onUndoAlias={onUndoAlias}
        />
      )}
      metaTestId="label-meta"
      albums={group.albums}
      listenCounts={listenCounts}
      onBack={onBack}
      onPlay={onPlay}
      tableProps={tableProps}
    />
  )
}
