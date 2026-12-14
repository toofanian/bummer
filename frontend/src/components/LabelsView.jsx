import { useState, useMemo } from 'react'
import AlbumTable from './AlbumTable'
import AlbumArtStrip from './AlbumArtStrip'
import { useIsMobile } from '../hooks/useIsMobile'
import { useLazyRender } from '../hooks/useLazyRender'
import { groupByLabel, UNKNOWN_LABEL } from '../lib/labels'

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

function LabelInitial({ name, size = 40 }) {
  return (
    <div
      className="rounded bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name === UNKNOWN_LABEL ? '?' : name.charAt(0).toUpperCase()}
    </div>
  )
}

function albumCountText(n) {
  return `${n} ${n === 1 ? 'album' : 'albums'}`
}

export default function LabelsView({
  albums,
  search,
  onFetchTracks,
  onPlay,
  onPlayTrack,
  playingId,
  playingTrackName,
  albumCollectionMap,
  selectedIds,
  onToggleSelect,
  onArtistClick,
  listenCounts = {},
  onShowDetails,
}) {
  const [selectedLabel, setSelectedLabel] = useState(null)
  const isMobile = useIsMobile()

  const allGroups = useMemo(() => groupByLabel(albums), [albums])
  const filteredGroups = useMemo(() => filterLabelGroups(allGroups, search), [allGroups, search])
  const { visible: lazyGroups, hasMore, sentinelRef } = useLazyRender(filteredGroups)

  if (selectedLabel) {
    const labelAlbums = allGroups.find(g => g.name === selectedLabel)?.albums ?? []
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-2 border-b border-border bg-surface flex-shrink-0">
          <button
            className="text-sm text-text-dim transition-colors duration-150 hover:text-text bg-transparent border-none cursor-pointer"
            onClick={() => setSelectedLabel(null)}
          >
            ← Back
          </button>
          <h2 className="text-base font-semibold">{selectedLabel}</h2>
          <span className="text-sm text-text-dim">{albumCountText(labelAlbums.length)}</span>
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          <AlbumTable
            albums={labelAlbums}
            loading={false}
            onFetchTracks={onFetchTracks}
            onPlay={onPlay}
            onPlayTrack={onPlayTrack}
            playingId={playingId}
            playingTrackName={playingTrackName}
            albumCollectionMap={albumCollectionMap}
            selectedIds={selectedIds}
            onToggleSelect={onToggleSelect}
            onArtistClick={onArtistClick}
            listenCounts={listenCounts}
            onShowDetails={onShowDetails}
          />
        </div>
      </div>
    )
  }

  if (filteredGroups.length === 0) {
    return <p className="p-4 text-sm text-text-dim italic">No labels found.</p>
  }

  return (
    <div className="flex flex-col">
      {lazyGroups.map(group => (
        <div
          key={group.name}
          data-testid={`label-row-${group.name}`}
          className="border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover"
          style={{ minHeight: 62 }}
          onClick={() => setSelectedLabel(group.name)}
        >
          {isMobile ? (
            <>
              <div className="flex items-center px-4 py-2">
                <LabelInitial name={group.name} />
                <div className="min-w-0 flex-1 ml-3">
                  <div className="flex items-center gap-2">
                    <span data-testid="label-name" className={`text-sm font-semibold ${group.name === UNKNOWN_LABEL ? 'text-text-dim italic' : 'text-text'}`}>{group.name}</span>
                    <span className="text-xs text-text-dim">{albumCountText(group.albums.length)}</span>
                  </div>
                </div>
              </div>
              <AlbumArtStrip albums={group.albums} size={62} onShowDetails={onShowDetails} />
            </>
          ) : (
            <div className="flex items-stretch">
              <div className="w-64 flex-shrink-0 flex items-center px-4 gap-3">
                <LabelInitial name={group.name} />
                <div className="min-w-0">
                  <div data-testid="label-name" className={`text-sm font-semibold truncate ${group.name === UNKNOWN_LABEL ? 'text-text-dim italic' : 'text-text'}`}>{group.name}</div>
                  <div className="text-xs text-text-dim mt-0.5">{albumCountText(group.albums.length)}</div>
                </div>
              </div>
              <div className="flex-1 min-w-0 flex items-center">
                <AlbumArtStrip albums={group.albums} size={62} onShowDetails={onShowDetails} />
              </div>
            </div>
          )}
        </div>
      ))}
      {hasMore && <div ref={sentinelRef} data-testid="load-more-sentinel" className="h-1" />}
    </div>
  )
}
