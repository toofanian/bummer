import AlbumDetailsTarget from './AlbumDetailsTarget'

// Overlapping album covers. With onShowDetails, long-press / right-click on
// a cover opens that album's details; a plain tap still reaches the row.
export default function AlbumArtStrip({ albums, size = 40, onShowDetails }) {
  return (
    <div className="flex items-center gap-0 min-w-0" style={{ overflow: 'hidden' }}>
      {albums.map((album, i) => (
        <div key={album.service_id} className="flex-shrink-0 first:ml-0" style={{ width: size, height: size, marginRight: i < albums.length - 1 ? -4 : 0 }}>
          <AlbumDetailsTarget album={album} onShowDetails={onShowDetails} button={null}>
            {album.image_url
              ? <img src={album.image_url} alt={album.name} width={size} height={size} draggable={false} className="rounded object-cover border border-border" style={{ width: size, height: size }} />
              : <div className="rounded bg-surface-2 border border-border" style={{ width: size, height: size }} aria-hidden="true" />
            }
          </AlbumDetailsTarget>
        </div>
      ))}
    </div>
  )
}
