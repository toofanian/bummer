// Album-art mosaic that adapts to how many albums it is given, so it never
// shows blank cells:
//   0  → one neutral placeholder
//   1  → full-bleed cover
//   2  → two halves side by side
//   3  → one cover on the left half, two stacked on the right
//   4+ → 2×2 from the first four
// Shared by CollectionCard and the Labels grid.

// Must differ from the card body (bg-surface-2) so missing art reads as a tile.
const PLACEHOLDER_BG = 'bg-hover-border'

const GRID_CLASSES = {
  0: 'grid-cols-1 grid-rows-1',
  1: 'grid-cols-1 grid-rows-1',
  2: 'grid-cols-2 grid-rows-1',
  3: 'grid-cols-2 grid-rows-2',
  4: 'grid-cols-2 grid-rows-2',
}

function Tile({ album, className = '' }) {
  if (album?.image_url) {
    return (
      <img
        data-testid="cover-mosaic-tile"
        loading="lazy"
        decoding="async"
        src={album.image_url}
        alt={album.name}
        className={`w-full h-full min-h-0 object-cover ${className}`}
      />
    )
  }
  return (
    <div
      data-testid="cover-mosaic-tile"
      className={`w-full h-full min-h-0 ${PLACEHOLDER_BG} ${className}`}
      {...(album
        ? { role: 'img', 'aria-label': album.name }
        : { 'aria-hidden': 'true' })}
    />
  )
}

export default function CoverMosaic({ albums = [], className = '' }) {
  const shown = albums.slice(0, 4)
  const layout = shown.length

  return (
    <div
      data-testid="cover-mosaic"
      data-layout={String(layout)}
      className={`grid w-full h-full ${GRID_CLASSES[layout]} ${className}`}
    >
      {layout === 0 ? (
        <Tile album={null} />
      ) : (
        shown.map((album, i) => (
          <Tile
            key={album.service_id ?? i}
            album={album}
            className={layout === 3 && i === 0 ? 'row-span-2' : ''}
          />
        ))
      )}
    </div>
  )
}
