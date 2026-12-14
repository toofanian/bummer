import { albumArtProps } from '../lib/albumArt'
// 2×2 cover-art mosaic, shared by CollectionCard, FolderCard and the Labels
// grid. Always four cells: covers fill them in order, and any cell without a
// cover (fewer than four covers, or a cover with no image) gets EMPTY_CELL_BG.

// Must read as a tile, not as the card body below the mosaic (which shows the
// page background). bg-border is clearly apart from bg-bg in both themes
// (#2e2e2e vs #111 dark, #d0d0d0 vs #f5f5f5 light) while staying subtle.
export const EMPTY_CELL_BG = 'bg-border'

// sizes: rendered width of one cell (CSS px or a `sizes` value).
export default function CoverMosaic({ covers = [], sizes = 150 }) {
  return (
    <div
      data-testid="cover-mosaic"
      className="grid grid-cols-2 grid-rows-2 w-full h-full"
    >
      {Array.from({ length: 4 }).map((_, i) => {
        const cover = covers[i]
        return cover?.src ? (
          <img
            data-testid="cover-mosaic-cell"
            key={cover.key ?? i}
            loading="lazy"
            decoding="async"
            {...albumArtProps(cover.src, sizes)}
            alt={cover.alt ?? ''}
            className="w-full h-full min-h-0 object-cover"
          />
        ) : (
          <div
            data-testid="cover-mosaic-cell"
            key={cover?.key ?? `empty-${i}`}
            className={`w-full h-full min-h-0 ${EMPTY_CELL_BG}`}
            aria-hidden="true"
          />
        )
      })}
    </div>
  )
}
