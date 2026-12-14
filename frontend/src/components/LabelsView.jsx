import { useState, useMemo } from 'react'
import AlbumArtStrip from './AlbumArtStrip'
import LabelPage from './LabelPage'
import CoverMosaic from './CoverMosaic'
import { ViewToggle } from './ViewToggle'
import { useIsMobile } from '../hooks/useIsMobile'
import VirtualList from './virtual/VirtualList'
import VirtualGrid from './virtual/VirtualGrid'
import {
  groupByLabel,
  sortLabelGroups,
  labelStats,
  formatEra,
  normalizeLabel,
  LABEL_SORTS,
} from '../lib/labels'

const EMPTY = {}
const SORT_KEY = 'bummer.labelsSort'
const SINGLETONS_KEY = 'bummer.labelsSingletons'
const VIEW_MODE_KEY = 'bummer.labelsView'

function readStored(key, valid, fallback) {
  try {
    const v = localStorage.getItem(key)
    if (v != null && valid(v)) return v
  } catch { /* ignore */ }
  return fallback
}

function writeStored(key, value) {
  try { localStorage.setItem(key, value) } catch { /* ignore */ }
}

function artistNames(album) {
  return (album.artists ?? []).map(a => (typeof a === 'string' ? a : a.name))
}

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

function albumCountText(n) {
  return `${n} ${n === 1 ? 'album' : 'albums'}`
}

function statLine(group) {
  const { eraStart, eraEnd } = labelStats(group)
  const era = formatEra(eraStart, eraEnd)
  return era ? `${albumCountText(group.albums.length)} · ${era}` : albumCountText(group.albums.length)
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
  selectedIds,
  onToggleSelect,
  onArtistClick,
  listenCounts = EMPTY,
  aliases = EMPTY,
  onSetAlias,
  onDeleteAlias,
  onMakeCollection,
  onOpenCollection,
}) {
  const [selectedKey, setSelectedKey] = useState(null)
  const [sort, setSortState] = useState(() =>
    readStored(SORT_KEY, v => LABEL_SORTS.some(s => s.value === v), 'albums'))
  const [singletons, setSingletonsState] = useState(() =>
    readStored(SINGLETONS_KEY, v => v === 'true' || v === 'false', 'true') === 'true')
  const [viewMode, setViewModeState] = useState(() =>
    readStored(VIEW_MODE_KEY, v => v === 'list' || v === 'grid', 'list'))
  const isMobile = useIsMobile()

  function setViewMode(v) {
    setViewModeState(v)
    writeStored(VIEW_MODE_KEY, v)
  }

  function setSort(v) {
    setSortState(v)
    writeStored(SORT_KEY, v)
  }

  function setSingletons(v) {
    setSingletonsState(v)
    writeStored(SINGLETONS_KEY, String(v))
  }

  // Ungrouped label list: used to look up a selected label and for the merge picker.
  const labelGroups = useMemo(() => groupByLabel(albums, aliases), [albums, aliases])
  const allGroups = useMemo(
    () => sortLabelGroups(groupByLabel(albums, aliases, { singletons }), sort, listenCounts),
    [albums, aliases, singletons, sort, listenCounts],
  )
  const filteredGroups = useMemo(() => filterLabelGroups(allGroups, search), [allGroups, search])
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
        onMakeCollection={onMakeCollection}
        onOpenCollection={onOpenCollection}
        onFetchTracks={onFetchTracks}
        onPlayTrack={onPlayTrack}
        playingId={playingId}
        playingTrackName={playingTrackName}
        playbackPaused={playbackPaused}
        albumCollectionMap={albumCollectionMap}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
        onArtistClick={onArtistClick}
      />
    )
  }

  const toolbar = (
    <div className="flex items-center gap-3 px-4 py-2 border-b border-border text-xs text-text-dim">
      <ViewToggle value={viewMode} onChange={setViewMode} label="Labels view mode" />
      <label className="flex items-center gap-1.5">
        <span className="sr-only">Sort labels</span>
        <select
          aria-label="Sort labels"
          className="bg-surface-2 text-text border border-border rounded px-2 py-1 text-xs"
          value={sort}
          onChange={e => setSort(e.target.value)}
        >
          {LABEL_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input
          type="checkbox"
          checked={singletons}
          onChange={e => setSingletons(e.target.checked)}
        />
        <span>Show single-album labels</span>
      </label>
    </div>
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
        {/* Only the rows of tiles near the viewport are rendered (#248). */}
        <div className="px-3 pt-3">
          <VirtualGrid
            items={filteredGroups}
            getKey={group => group.key}
            rowClassName="grid grid-cols-2 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3 md:gap-2 pb-3 md:pb-2"
            restoreKey="labels-grid"
            resetKey={resetKey}
            renderItem={group => (
              <button
                key={group.key}
                type="button"
                data-testid={`label-tile-${group.name}`}
                onClick={() => setSelectedKey(group.key)}
                className="group flex flex-col text-left bg-bg-elevated border border-border rounded-md overflow-hidden cursor-pointer p-0 hover:bg-hover transition-colors duration-150"
              >
                <div className="aspect-square w-full relative">
                  <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
                </div>
                <div className="px-2 py-2">
                  <div
                    className={`text-sm font-medium leading-snug line-clamp-2 break-words ${group.kind === 'label' ? 'text-text group-hover:text-text-hover' : 'text-text-dim italic'}`}
                    title={group.name}
                  >
                    {group.name}
                  </div>
                  <div className="text-xs text-text-dim mt-0.5">{statLine(group)}</div>
                </div>
              </button>
            )}
          />
        </div>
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
