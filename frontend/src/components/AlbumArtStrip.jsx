import { albumArtProps } from '../lib/albumArt'
export default function AlbumArtStrip({ albums, size = 40 }) {
  return (
    <div className="flex items-center gap-0 min-w-0" style={{ overflow: 'hidden' }}>
      {albums.map((album, i) => (
        <div key={album.service_id} className="flex-shrink-0 first:ml-0" style={{ width: size, height: size, marginRight: i < albums.length - 1 ? -4 : 0 }}>
          {album.image_url
            ? <img {...albumArtProps(album.image_url, size)} loading="lazy" decoding="async" alt={album.name} width={size} height={size} className="rounded object-cover border border-border" style={{ width: size, height: size }} />
            : <div className="rounded bg-surface-2 border border-border" style={{ width: size, height: size }} aria-hidden="true" />
          }
        </div>
      ))}
    </div>
  )
}
