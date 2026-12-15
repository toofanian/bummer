import { useState, useMemo, useEffect } from 'react'
import AlbumArtStrip from './AlbumArtStrip'
import CoverMosaic from './CoverMosaic'
import GroupBrowseToolbar from './GroupBrowseToolbar'
import GroupGrid from './GroupGrid'
import LabelPage from './LabelPage'
import { useStoredState } from '../hooks/useStoredState'
import { useIsMobile } from '../hooks/useIsMobile'
import VirtualList from './virtual/VirtualList'
import {
  groupByLabel,
  sortLabelGroups,
  normalizeLabel,
  splitLabels,
  LABEL_SORTS,
} from '../lib/labels'
import { artistNames, plural } from '../lib/libraryGroups'

const EMPTY = {}
const SORT_KEY = 'bummer.labelsSort'
const SINGLETONS_KEY = 'bummer.labelsSingletons'
const VIEW_MODE_KEY = 'bummer.labelsView'

function filterLabelGroups(groups, search) {
  if (!search) return groups
  const q = search.toLowerCase()
  return groups.filter(group =>
    group.name.toLowerCase().includes(q) ||
    group.albums.some(a =>
      a.name.toLowerCase().includes(q) ||
      artistNames(a).some(n => n.toLowerCase().includes(q))
    )
  )
}

function LabelInitial({ group, size = 40 }) {
  return (
    <div
      className="rounded bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {group.kind === 'label' ? group.name.charAt(0).toUpperCase() : group.kind === 'unknown' ? '?' : '·'}
    </div>
  )
}

function statLine(group) {
  return plural(group.albums.length, 'album')
}

export default function LabelsView({
  albums,
  search,
  onFetchTracks,
  onPlay,
  onPlayTrack,
  playingId,
  playingTrackName,
  playbackPaused = false,
  albumCollectionMap,
  onEditTags,
  onArtistClick,
  listenCounts = EMPTY,
  aliases = EMPTY,
  onSetAlias,
  onDeleteAlias,
  onOpenAlbum,
  // { label, albumId }: open the page of this album's label (from the Library row link)
  targetLabel = null,
  onClearTargetLabel,
}) {
  const [selectedKey, setSelectedKey] = useState(null)
  const [sort, setSort] = useStoredState(SORT_KEY, v => LABEL_SORTS.some(s => s.value === v), 'albums')
  const [singletonsStored, setSingletonsStored] = useStoredState(
    SINGLETONS_KEY, v => v === 'true' || v === 'false', 'true')
  const singletons = singletonsStored === 'true'
  const [viewMode, setViewMode] = useStoredState(VIEW_MODE_KEY, v => v === 'list' || v === 'grid', 'list')
  const isMobile = useIsMobile()

  // Ungrouped label list: used to look up a selected label and for the merge picker.
  const labelGroups = useMemo(() => groupByLabel(albums, aliases), [albums, aliases])
  const allGroups = useMemo(
    () => sortLabelGroups(groupByLabel(albums, aliases, { singletons }), sort, listenCounts),
    [albums, aliases, singletons, sort, listenCounts],
  )
  const filteredGroups = useMemo(() => filterLabelGroups(allGroups, search), [allGroups, search])

  useEffect(() => {
    if (!targetLabel) return
    const wanted = normalizeLabel(splitLabels(targetLabel.label)[0] ?? '').key
    const holding = labelGroups.filter(g => g.albums.some(a => a.service_id === targetLabel.albumId))
    const group = labelGroups.find(g => g.key === wanted) ?? holding[0]
    if (group) setSelectedKey(group.key)
    onClearTargetLabel?.()
  }, [targetLabel, labelGroups, onClearTargetLabel])
  const resetKey = `${sort}:${singletons}:${search}`

  const selectedGroup = selectedKey
    ? allGroups.find(g => g.key === selectedKey) ?? labelGroups.find(g => g.key === selectedKey)
    : null

  if (selectedGroup) {
    return (
      <LabelPage
        group={selectedGroup}
        allGroups={labelGroups}
        listenCounts={listenCounts}
        onBack={() => setSelectedKey(null)}
        onPlay={onPlay}
        onRename={(group, name) => {
          onSetAlias?.(group.key, name)
          setSelectedKey(normalizeLabel(name).key)
        }}
        onMerge={(group, target) => {
          onSetAlias?.(group.key, target)
          setSelectedKey(normalizeLabel(target).key)
        }}
        onUndoAlias={rawKey => onDeleteAlias?.(rawKey)}
        onFetchTracks={onFetchTracks}
        onPlayTrack={onPlayTrack}
        onOpenAlbum={onOpenAlbum}
        playingId={playingId}
        playingTrackName={playingTrackName}
        playbackPaused={playbackPaused}
        albumCollectionMap={albumCollectionMap}
        onEditTags={onEditTags}
        onArtistClick={onArtistClick}
      />
    )
  }

  const toolbar = (
    <GroupBrowseToolbar
      noun="labels"
      sort={sort}
      onSortChange={setSort}
      singletons={singletons}
      onSingletonsChange={v => setSingletonsStored(String(v))}
      singletonsLabel="Show single-album labels"
      viewMode={viewMode}
      onViewModeChange={setViewMode}
    />
  )

  if (filteredGroups.length === 0) {
    return (
      <div className="flex flex-col">
        {toolbar}
        <p className="p-4 text-sm text-text-dim italic">No labels found.</p>
      </div>
    )
  }

  if (viewMode === 'grid') {
    return (
      <div className="flex flex-col">
        {toolbar}
        <GroupGrid
          groups={filteredGroups}
          restoreKey="labels-grid"
          resetKey={resetKey}
          testIdPrefix="label"
          isSpecial={g => g.kind !== 'label'}
          card
          renderArt={g => (
            <CoverMosaic covers={g.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
          )}
          statLine={statLine}
          onOpen={g => setSelectedKey(g.key)}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {toolbar}
      {/* Only the labels near the viewport are rendered (#248). */}
      <VirtualList
        className="flex flex-col"
        items={filteredGroups}
        getKey={group => group.key}
        estimateSize={isMobile ? 125 : 63}
        restoreKey="labels-list"
        resetKey={resetKey}
        renderItem={group => (
        <div
          data-testid={`label-row-${group.name}`}
          className="border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover"
          style={{ minHeight: 62 }}
          onClick={() => setSelectedKey(group.key)}
        >
          {isMobile ? (
            <>
              <div className="flex items-center px-4 py-2">
                <LabelInitial group={group} />
                <div className="min-w-0 flex-1 ml-3">
                  <div className="flex items-center gap-2">
                    <span data-testid="label-name" className={`text-sm font-semibold ${group.kind === 'label' ? 'text-text' : 'text-text-dim italic'}`}>{group.name}</span>
                    <span className="text-xs text-text-dim">{statLine(group)}</span>
                  </div>
                </div>
              </div>
              <div data-testid="row-art-strip" className="px-4 pb-2"><AlbumArtStrip albums={group.albums} size={62} /></div>
            </>
          ) : (
            <div className="flex items-stretch">
              <div className="w-64 flex-shrink-0 flex items-center px-4 gap-3">
                <LabelInitial group={group} />
                <div className="min-w-0">
                  <div data-testid="label-name" className={`text-sm font-semibold truncate ${group.kind === 'label' ? 'text-text' : 'text-text-dim italic'}`}>{group.name}</div>
                  <div className="text-xs text-text-dim mt-0.5">{statLine(group)}</div>
                </div>
              </div>
              <div className="flex-1 min-w-0 flex items-center">
                <AlbumArtStrip albums={group.albums} size={62} />
              </div>
            </div>
          )}
        </div>
      )}
      />
    </div>
  )
}
