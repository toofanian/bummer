// Small always-visible ⓘ in the corner of an album tile. Opens the album
// details sheet without triggering the tile's own tap (play / select).
const SIZES = {
  md: 'top-1 right-1 w-6 h-6 text-sm',
  // For small thumbnails (e.g. the 44px Added/Played strip).
  sm: 'top-0.5 right-0.5 w-4 h-4 text-[10px]',
}

// inline: a trailing button in a list row (not overlaid on art).
const INLINE = 'w-8 h-8 text-lg bg-transparent text-text hover:bg-hover'

export default function AlbumInfoButton({ album, onShowDetails, size = 'md', inline = false }) {
  const placement = inline
    ? INLINE
    : `absolute z-[1] bg-black/60 text-white hover:bg-black/80 ${SIZES[size]}`
  return (
    <button
      type="button"
      aria-label={`Album details: ${album.name}`}
      title="Album details"
      className={`album-info-btn flex-shrink-0 p-0 flex items-center justify-center rounded-full border-none leading-none cursor-pointer ${placement}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onShowDetails(album.service_id, album) }}
    >
      ⓘ
    </button>
  )
}
