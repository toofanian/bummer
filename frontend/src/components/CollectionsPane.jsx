import { useMemo } from 'react'
import AlbumPromptBar from './AlbumPromptBar'
import BrowserHeader from './BrowserHeader'
import CollectionGrid from './CollectionGrid'
import CollectionList from './CollectionList'
import FolderRow from './FolderRow'
import { getFolderContents, getFolderPath } from '../lib/folderContents'

// Unified folder/collection browser (same on phone and Mac).
// A collection is in a folder when collectionFoldersMap lists that folder for it.
// Root = root folders + collections with no folder. Inside a folder = its child
// folders + collections filed in it. `flat` (search) lists collections only.
export default function CollectionsPane({
  collections,
  onEnter,
  onDelete,
  onRename,
  onReorder,
  albumsByCollection = {},
  albumCollectionMap,
  collectionsForPicker,
  session,
  onBulkAdd,
  onCreateCollection,
  onCreateFolder,
  allFolders,
  selectedFolderId,
  onSelectFolder,
  viewMode,
  onViewModeChange,
  onEditFolders,
  onOpenFolderManager,
  collectionFoldersMap,
  flat = false,
}) {
  const currentFolderId = flat ? null : (selectedFolderId ?? null)
  const path = useMemo(() => getFolderPath(allFolders || [], currentFolderId), [allFolders, currentFolderId])

  const { folders, collections: levelCollections } = useMemo(() => {
    if (flat) return { folders: [], collections }
    return getFolderContents({
      allFolders: allFolders || [],
      collections,
      collectionFoldersMap: collectionFoldersMap || {},
      albumsByCollection,
      folderId: currentFolderId,
    })
  }, [flat, allFolders, collections, collectionFoldersMap, albumsByCollection, currentFolderId])

  const navigate = (id) => onSelectFolder?.(id ?? null)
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
        onManageFolders={onOpenFolderManager}
      >
        <div
          className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-16"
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
                  onEditFolders={onEditFolders || onEnter}
                />
              )}
            </div>
          )}
        </div>
      </BrowserHeader>

      {isRoot && !flat && (
        <AlbumPromptBar
          albumCollectionMap={albumCollectionMap || {}}
          collections={collectionsForPicker || []}
          session={session}
          onBulkAdd={async (collectionId, albumIds) => {
            if (onBulkAdd) await onBulkAdd(collectionId, albumIds)
          }}
          onCreate={(name) => onCreateCollection?.(name, null)}
        />
      )}
    </div>
  )
}
