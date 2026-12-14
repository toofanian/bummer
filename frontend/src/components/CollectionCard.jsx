import { albumArtProps } from '../lib/albumArt'
import CoverMosaic, { EMPTY_CELL_BG } from './CoverMosaic'
import { CARD_CAPTION_CLASS, CARD_TOP_OFFSET_CLASS } from './cardLayout'

export default function CollectionCard({ collection, albums, onOpen }) {
  const coverAlbum = collection.cover_album_id
    ? albums.find(a => a.service_id === collection.cover_album_id)
    : null

  const isEmpty = albums.length === 0

  return (
    <div className={CARD_TOP_OFFSET_CLASS}>
      <button
        type="button"
        data-testid="collection-card"
        onClick={() => onOpen(collection)}
        className="w-full group flex flex-col text-left bg-bg-elevated border border-border rounded-md overflow-hidden cursor-pointer p-0 hover:bg-hover transition-colors duration-150"
      >
        <div className="aspect-square w-full relative">
          {isEmpty || (coverAlbum && !coverAlbum.image_url) ? (
            <div
              data-testid="collection-card-placeholder"
              className={`w-full h-full ${EMPTY_CELL_BG}`}
              aria-hidden="true"
            />
          ) : coverAlbum ? (
            <img loading="lazy" decoding="async"
              {...albumArtProps(coverAlbum.image_url, 300)}
              alt={coverAlbum.name}
              className="w-full h-full object-cover"
            />
          ) : (
            <CoverMosaic
              covers={albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))}
            />
          )}
        </div>
        <div data-testid="card-caption" className={CARD_CAPTION_CLASS}>
          <div
            className="text-sm font-medium leading-snug text-text group-hover:text-text-hover line-clamp-2 break-words"
            title={collection.name}
          >
            {collection.name}
          </div>
        </div>
      </button>
    </div>
  )
}
