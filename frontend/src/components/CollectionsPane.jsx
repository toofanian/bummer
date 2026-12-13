import { useState, useEffect, useMemo } from 'react'
import AlbumPromptBar from './AlbumPromptBar'
import BrowserHeader from './BrowserHeader'
import CollectionGrid from './CollectionGrid'
import CollectionList from './CollectionList'
import FolderRow from './FolderRow'
import { getFolderContents, getFolderPath } from '../lib/folderContents'

// Unified folder/collection browser (same on phone and Mac).
// Folders are tags; a collection is in a folder when collection_tags links them.
// Root = root folders + collections with no folder. Inside a folder = its child
// folders + collections tagged with it. `flat` (search) lists collections only.
export default function CollectionsPane({
  collections,
  onEnter,
  onDelete,
  onRename,
  onReorder,
  onFetchAlbums,
  albumCollectionMap,
  collectionsForPicker,
  session,
  onBulkAdd,
  onCreateCollection,
  onCreateFolder,
  tags,
  selectedTagId,
  onSelectTag,
  viewMode,
  onViewModeChange,
  onManageTags,
  onOpenTagManager,
  collectionTagsMap,
  flat = false,
}) {
  const [artMap, setArtMap] = useState({})

  // Eagerly load album art per collection (collection + folder mosaics).
  useEffect(() => {
    if (!onFetchAlbums || !collections.length) return
    collections.forEach(col => {
      if (artMap[col.id]) return
      setArtMap(prev => ({ ...prev, [col.id]: { albums: [], loading: true } }))
      onFetchAlbums(col.id).then(albums => {
        setArtMap(prev => ({ ...prev, [col.id]: { albums: albums || [], loading: false } }))
      })
    })
  }, [collections])  // eslint-disable-line react-hooks/exhaustive-deps

  const albumsByCollection = useMemo(() => {
    const out = {}
    Object.entries(artMap).forEach(([colId, entry]) => {
      out[colId] = entry?.albums || []
    })
    return out
  }, [artMap])

  // Refresh art for one collection after bulk-adding albums from the strip.
  async function refreshCollectionArt(collectionId) {
    if (!onFetchAlbums) return
    const albums = await onFetchAlbums(collectionId)
    setArtMap(prev => ({ ...prev, [collectionId]: { albums: albums || [], loading: false } }))
  }

  const currentFolderId = flat ? null : (selectedTagId ?? null)
  const path = useMemo(() => getFolderPath(tags || [], currentFolderId), [tags, currentFolderId])

  const { folders, collections: levelCollections } = useMemo(() => {
    if (flat) return { folders: [], collections }
    return getFolderContents({
      tags: tags || [],
      collections,
      collectionTagsMap: collectionTagsMap || {},
      albumsByCollection,
      folderId: currentFolderId,
    })
  }, [flat, tags, collections, collectionTagsMap, albumsByCollection, currentFolderId])

  const navigate = (id) => onSelectTag?.(id ?? null)
  const isRoot = currentFolderId == null
  const emptyMessage = isRoot ? 'No collections yet' : 'This folder is empty'
  const effectiveViewMode = viewMode === 'list' ? 'list' : 'grid'

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <BrowserHeader
        path={path}
        onNavigate={navigate}
        viewMode={effectiveViewMode}
        onViewModeChange={onViewModeChange || (() => {})}
        onCreateCollection={(name) => onCreateCollection?.(name, currentFolderId)}
        onCreateFolder={(name) => onCreateFolder?.(name, currentFolderId)}
        onManageFolders={onOpenTagManager}
      />

      <div
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain"
        data-testid="collections-content"
      >
        {effectiveViewMode === 'grid' ? (
          <CollectionGrid
            folders={folders}
            collections={levelCollections}
            albumsByCollection={albumsByCollection}
            onOpen={onEnter}
            onOpenFolder={navigate}
            emptyMessage={emptyMessage}
          />
        ) : folders.length === 0 && levelCollections.length === 0 ? (
          <p className="p-4 text-sm text-text-dim italic">{emptyMessage}</p>
        ) : (
          <div className="p-3">
            {folders.map(folder => (
              <FolderRow key={folder.id} folder={folder} onOpen={navigate} />
            ))}
            {levelCollections.length > 0 && (
              <CollectionList
                collections={levelCollections}
                albumsByCollection={albumsByCollection}
                onOpen={onEnter}
                onRename={onRename}
                onDelete={onDelete}
                onReorder={onReorder}
                onManageTags={onManageTags || onEnter}
              />
            )}
          </div>
        )}
      </div>

      {isRoot && !flat && (
        <AlbumPromptBar
          albumCollectionMap={albumCollectionMap || {}}
          collections={collectionsForPicker || []}
          session={session}
          onBulkAdd={async (collectionId, albumIds) => {
            if (onBulkAdd) await onBulkAdd(collectionId, albumIds)
            await refreshCollectionArt(collectionId)
          }}
          onCreate={(name) => onCreateCollection?.(name, null)}
        />
      )}
    </div>
  )
}
