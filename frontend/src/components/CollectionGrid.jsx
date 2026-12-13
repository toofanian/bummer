import CollectionCard from './CollectionCard'
import FolderCard from './FolderCard'

// Grid of folder tiles (first) and collection tiles.
export default function CollectionGrid({
  folders = [],
  collections,
  albumsByCollection,
  onOpen,
  onOpenFolder,
  emptyMessage = 'No collections yet',
}) {
  if ((!collections || collections.length === 0) && folders.length === 0) {
    return (
      <div className="p-4 text-sm text-text-dim italic">{emptyMessage}</div>
    )
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3 md:gap-2 p-3">
      {folders.map(folder => (
        <FolderCard key={`folder-${folder.id}`} folder={folder} onOpen={onOpenFolder} />
      ))}
      {(collections || []).map(collection => (
        <CollectionCard
          key={collection.id}
          collection={collection}
          albums={albumsByCollection?.[collection.id] ?? []}
          onOpen={onOpen}
        />
      ))}
    </div>
  )
}
