import { useState, useMemo, useEffect } from 'react'
import AlbumArtStrip from './AlbumArtStrip'
import ArtistPage from './ArtistPage'
import ArtistProfileImage from './ArtistProfileImage'
import GroupBrowseToolbar from './GroupBrowseToolbar'
import { useIsMobile } from '../hooks/useIsMobile'
import VirtualList from './virtual/VirtualList'
import { useStoredState } from '../hooks/useStoredState'
import { groupByArtist } from '../lib/artists'
import { ARTIST_SORTS, sortGroups, eraOf, formatEra } from '../lib/libraryGroups'

const EMPTY = {}
const SORT_KEY = 'bummer.artistsSort'

function filterArtistGroups(groups, search) {
  if (!search) return groups
  const q = search.toLowerCase()
  return groups.filter(group =>
    group.name.toLowerCase().includes(q) ||
    group.albums.some(a => a.name.toLowerCase().includes(q))
  )
}

function albumCountText(n) {
  return `${n} ${n === 1 ? 'album' : 'albums'}`
}

function statLine(group) {
  const { eraStart, eraEnd } = eraOf(group.albums)
  const era = formatEra(eraStart, eraEnd)
  return era ? `${albumCountText(group.albums.length)} · ${era}` : albumCountText(group.albums.length)
}

export default function ArtistsView({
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
  targetArtist = null,
  onClearTargetArtist,
  listenCounts = EMPTY,
  artistImages = EMPTY,
  aliases = EMPTY,
  onMakeCollection,
  onOpenCollection,
  onOpenAlbum,
}) {
  const [selectedKey, setSelectedKey] = useState(null)
  const [sort, setSort] = useStoredState(SORT_KEY, v => ARTIST_SORTS.some(s => s.value === v), 'az')
  const isMobile = useIsMobile()

  // Navigate to target artist when provided externally (e.g. clicking artist in AlbumTable)
  useEffect(() => {
    if (targetArtist) {
      setSelectedKey(targetArtist)
      onClearTargetArtist?.()
    }
  }, [targetArtist, onClearTargetArtist])

  const allGroups = useMemo(
    () => sortGroups(groupByArtist(albums), sort, listenCounts),
    [albums, sort, listenCounts],
  )
  const filteredGroups = useMemo(() => filterArtistGroups(allGroups, search), [allGroups, search])

  const selectedGroup = selectedKey
    ? allGroups.find(g => g.key === selectedKey)
    : null

  if (selectedGroup) {
    return (
      <ArtistPage
        group={selectedGroup}
        imageUrl={artistImages[selectedGroup.name] ?? null}
        aliases={aliases}
        listenCounts={listenCounts}
        onBack={() => setSelectedKey(null)}
        onPlay={onPlay}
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
        onOpenAlbum={onOpenAlbum}
      />
    )
  }

  const toolbar = (
    <GroupBrowseToolbar
      noun="artists"
      sorts={ARTIST_SORTS}
      sort={sort}
      onSortChange={setSort}
    />
  )

  if (filteredGroups.length === 0) {
    return (
      <div className="flex flex-col">
        {toolbar}
        <p className="p-4 text-sm text-text-dim italic">No artists found.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {toolbar}
      {/* Only the artists near the viewport are rendered (#248). */}
      <VirtualList
        className="flex flex-col"
        items={filteredGroups}
        getKey={group => group.key}
        estimateSize={isMobile ? 125 : 63}
        restoreKey="artists"
        resetKey={`${sort}:${search}`}
        renderItem={group => {
        const nameClass = 'text-sm font-semibold text-text'
        return (
          <div
            data-testid={`artist-row-${group.name}`}
            className="border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover"
            style={{ minHeight: 62 }}
            onClick={() => setSelectedKey(group.key)}
          >
            {isMobile ? (
              <>
                <div className="flex items-center px-4 py-2">
                  <ArtistProfileImage name={group.name} imageUrl={artistImages[group.name]} />
                  <div className="min-w-0 flex-1 ml-3">
                    <div className="flex items-center gap-2">
                      <span data-testid="artist-name" className={nameClass}>{group.name}</span>
                      <span className="text-xs text-text-dim">{statLine(group)}</span>
                    </div>
                  </div>
                </div>
                <div data-testid="row-art-strip" className="px-4 pb-2"><AlbumArtStrip albums={group.albums} size={62} /></div>
              </>
            ) : (
              <div className="flex items-stretch">
                <div className="w-64 flex-shrink-0 flex items-center px-4 gap-3">
                  <ArtistProfileImage name={group.name} imageUrl={artistImages[group.name]} />
                  <div className="min-w-0">
                    <div data-testid="artist-name" className={`${nameClass} truncate`}>{group.name}</div>
                    <div className="text-xs text-text-dim mt-0.5">{statLine(group)}</div>
                  </div>
                </div>
                <div className="flex-1 min-w-0 flex items-center">
                  <AlbumArtStrip albums={group.albums} size={62} />
                </div>
              </div>
            )}
          </div>
        )
      }}
      />
    </div>
  )
}
