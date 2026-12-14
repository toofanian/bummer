// Small always-visible ⓘ in the corner of an album tile. Opens the album
// details sheet without triggering the tile's own tap (play / select).
const SIZES = {
  md: 'top-1 right-1 w-6 h-6 text-sm',
  // For small thumbnails (e.g. the 44px Added/Played strip).
  sm: 'top-0.5 right-0.5 w-4 h-4 text-[10px]',
}

export default function AlbumInfoButton({ album, onShowDetails, size = 'md' }) {
  return (
    <button
      type="button"
      aria-label={`Album details: ${album.name}`}
      className={`album-info-btn absolute z-[1] p-0 flex items-center justify-center rounded-full border-none bg-black/60 text-white leading-none cursor-pointer hover:bg-black/80 ${SIZES[size]}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onShowDetails(album.service_id, album) }}
    >
      ⓘ
    </button>
  )
}
