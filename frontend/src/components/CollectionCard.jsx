import CoverMosaic from './CoverMosaic'

export default function CollectionCard({ collection, albums, onOpen }) {
  const coverAlbum = collection.cover_album_id
    ? albums.find(a => a.service_id === collection.cover_album_id)
    : null

  const isEmpty = albums.length === 0

  return (
    <button
      type="button"
      data-testid="collection-card"
      onClick={() => onOpen(collection)}
      className="group flex flex-col text-left bg-bg-elevated border border-border rounded-md overflow-hidden cursor-pointer p-0 hover:bg-hover transition-colors duration-150"
    >
      <div className="aspect-square w-full relative">
        {isEmpty ? (
          <div data-testid="collection-card-placeholder" className="w-full h-full">
            <CoverMosaic albums={[]} />
          </div>
        ) : (
          <CoverMosaic albums={coverAlbum ? [coverAlbum] : albums} />
        )}
      </div>
      <div className="px-2 py-2">
        <div
          className="text-sm font-medium leading-snug text-text group-hover:text-text-hover line-clamp-2 break-words"
          title={collection.name}
        >
          {collection.name}
        </div>
      </div>
    </button>
  )
}
