import { useState, useMemo, useEffect } from 'react'
import AlbumArtStrip from './AlbumArtStrip'
import ArtistPage from './ArtistPage'
import ArtistProfileImage from './ArtistProfileImage'
import CoverMosaic from './CoverMosaic'
import GroupBrowseToolbar from './GroupBrowseToolbar'
import GroupGrid from './GroupGrid'
import { useIsMobile } from '../hooks/useIsMobile'
import { useLazyRender } from '../hooks/useLazyRender'
import { useStoredState } from '../hooks/useStoredState'
import { groupByArtist, resolveArtistKey } from '../lib/artists'
import { artistKey } from '../lib/libraryGroups'
import { GROUP_SORTS, sortGroups, eraOf, formatEra } from '../lib/libraryGroups'

const EMPTY = {}
const SORT_KEY = 'bummer.artistsSort'
const SINGLETONS_KEY = 'bummer.artistsSingletons'
const VIEW_MODE_KEY = 'bummer.artistsViewMode'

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

const isSpecial = g => g.kind !== 'artist'

// Profile photos are keyed by Spotify's spelling, which a rename replaces.
const imageFor = (images, group) => images[group.imageName ?? group.name] ?? images[group.name]

function RowArt({ group, imageUrl }) {
  if (isSpecial(group)) {
    return (
      <div className="w-10 h-10 rounded-full bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0">·</div>
    )
  }
  return <ArtistProfileImage name={group.name} imageUrl={imageUrl} />
}

function TileArt({ group, imageUrl }) {
  if (imageUrl && !isSpecial(group)) {
    return <img src={imageUrl} alt={group.name} loading="lazy" decoding="async" className="w-full h-full rounded-full object-cover" />
  }
  return (
    <div className="w-full h-full rounded-full overflow-hidden">
      <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
    </div>
  )
}

export default function ArtistsView({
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
  targetArtist = null,
  onClearTargetArtist,
  listenCounts = EMPTY,
  artistImages = EMPTY,
  labelAliases = EMPTY,
  artistAliases = EMPTY,
  onSetArtistAlias,
  onDeleteArtistAlias,
  onMakeCollection,
  onOpenCollection,
}) {
  const [selectedKey, setSelectedKey] = useState(null)
  const [sort, setSort] = useStoredState(SORT_KEY, v => GROUP_SORTS.some(s => s.value === v), 'az')
  const [singletonsStored, setSingletonsStored] = useStoredState(
    SINGLETONS_KEY, v => v === 'true' || v === 'false', 'false')
  const singletons = singletonsStored === 'true'
  const [viewMode, setViewMode] = useStoredState(VIEW_MODE_KEY, v => v === 'list' || v === 'grid', 'list')
  const isMobile = useIsMobile()

  // Navigate to target artist when provided externally (e.g. clicking artist in AlbumTable)
  useEffect(() => {
    if (targetArtist) {
      setSelectedKey(resolveArtistKey(targetArtist, artistAliases))
      onClearTargetArtist?.()
    }
  }, [targetArtist, onClearTargetArtist, artistAliases])

  // Ungrouped artist list: finds an artist that sits inside the single-album bucket.
  const artistGroups = useMemo(() => groupByArtist(albums, artistAliases), [albums, artistAliases])
  const allGroups = useMemo(
    () => sortGroups(groupByArtist(albums, artistAliases, { singletons }), sort, listenCounts),
    [albums, artistAliases, singletons, sort, listenCounts],
  )
  const filteredGroups = useMemo(() => filterArtistGroups(allGroups, search), [allGroups, search])
  const { visible: lazyGroups, hasMore, sentinelRef } = useLazyRender(filteredGroups)

  const selectedGroup = selectedKey
    ? allGroups.find(g => g.key === selectedKey) ?? artistGroups.find(g => g.key === selectedKey)
    : null

  if (selectedGroup) {
    return (
      <ArtistPage
        group={selectedGroup}
        allGroups={artistGroups}
        imageUrl={imageFor(artistImages, selectedGroup) ?? null}
        labelAliases={labelAliases}
        artistAliases={artistAliases}
        listenCounts={listenCounts}
        onBack={() => setSelectedKey(null)}
        onPlay={onPlay}
        onRename={(group, name) => {
          onSetArtistAlias?.(group.key, name)
          setSelectedKey(artistKey(name))
        }}
        onMerge={(group, target) => {
          onSetArtistAlias?.(group.key, target)
          setSelectedKey(artistKey(target))
        }}
        onUndoAlias={(rawKey, src) => {
          onDeleteArtistAlias?.(rawKey)
          // Undoing a rename removes this group: follow the artist back to its old name.
          if (src?.kind === 'rename') setSelectedKey(rawKey)
        }}
        onMakeCollection={onMakeCollection}
        onOpenCollection={onOpenCollection}
        onFetchTracks={onFetchTracks}
        onPlayTrack={onPlayTrack}
        playingId={playingId}
        playingTrackName={playingTrackName}
        albumCollectionMap={albumCollectionMap}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
      />
    )
  }

  const toolbar = (
    <GroupBrowseToolbar
      noun="artists"
      sort={sort}
      onSortChange={setSort}
      singletons={singletons}
      onSingletonsChange={v => setSingletonsStored(String(v))}
      singletonsLabel="Group single-album artists"
      viewMode={viewMode}
      onViewModeChange={setViewMode}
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

  const sentinel = hasMore && <div ref={sentinelRef} data-testid="load-more-sentinel" className="h-1" />

  if (viewMode === 'grid') {
    return (
      <div className="flex flex-col">
        {toolbar}
        <GroupGrid
          groups={lazyGroups}
          testIdPrefix="artist"
          isSpecial={isSpecial}
          renderArt={g => <TileArt group={g} imageUrl={imageFor(artistImages, g)} />}
          statLine={statLine}
          onOpen={g => setSelectedKey(g.key)}
        />
        {sentinel}
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {toolbar}
      {lazyGroups.map(group => {
        const nameClass = `text-sm font-semibold ${isSpecial(group) ? 'text-text-dim italic' : 'text-text'}`
        return (
          <div
            key={group.key}
            data-testid={`artist-row-${group.name}`}
            className="border-b border-border cursor-pointer transition-colors duration-100 hover:bg-hover"
            style={{ minHeight: 62 }}
            onClick={() => setSelectedKey(group.key)}
          >
            {isMobile ? (
              <>
                <div className="flex items-center px-4 py-2">
                  <RowArt group={group} imageUrl={imageFor(artistImages, group)} />
                  <div className="min-w-0 flex-1 ml-3">
                    <div className="flex items-center gap-2">
                      <span data-testid="artist-name" className={nameClass}>{group.name}</span>
                      <span className="text-xs text-text-dim">{statLine(group)}</span>
                    </div>
                  </div>
                </div>
                <AlbumArtStrip albums={group.albums} size={62} />
              </>
            ) : (
              <div className="flex items-stretch">
                <div className="w-64 flex-shrink-0 flex items-center px-4 gap-3">
                  <RowArt group={group} imageUrl={imageFor(artistImages, group)} />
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
      })}
      {sentinel}
    </div>
  )
}
