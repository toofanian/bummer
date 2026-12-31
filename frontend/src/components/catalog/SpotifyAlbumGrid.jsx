import { isInLibrary } from '../../lib/catalog'
import { yearOf, artistNames } from '../../lib/libraryGroups'
import { formatAlbumType } from '../../utils/albumDetails'
import { CheckIcon, PlusIcon } from '../icons'
import Spinner from '../ui/Spinner'
import CoverImage from '../ui/CoverImage'
import { useCatalog } from './CatalogContext'

function SaveMark({ album, owned, saving, onSave }) {
  const base = 'absolute right-1.5 bottom-1.5 w-8 h-8 p-0 rounded-full flex items-center justify-center shadow'
  if (owned) {
    return (
      <span aria-label={`${album.name} is in your library`} title="In your library" className={`${base} bg-accent text-on-accent`}>
        <CheckIcon size={14} />
      </span>
    )
  }
  return (
    <button
      type="button"
      disabled={saving}
      aria-label={saving ? `Adding ${album.name} to library` : `Add ${album.name} to library`}
      title="Add to library"
      onClick={e => { e.stopPropagation(); onSave(album) }}
      className={`${base} bg-black/70 text-white border border-solid border-white/40 cursor-pointer hover:bg-black/85 disabled:cursor-default`}
    >
      {saving ? <Spinner size={14} label="" /> : <PlusIcon size={14} />}
    </button>
  )
}

/**
 * Albums from the catalogue (#365, #397): a grid of covers. Albums already in the
 * library have a check; the rest a + that adds them. A tap opens the album.
 */
const GRID = 'p-0 m-0 grid grid-cols-2 min-[520px]:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3 gap-y-4'
// One scrolling row of smaller tiles, for a short list above other results.
const STRIP = 'flex gap-3 overflow-x-auto -mx-4 px-4 pt-0 pb-1 my-0 [&>li]:w-[28%] [&>li]:max-w-36 [&>li]:flex-shrink-0'

export default function SpotifyAlbumGrid({ albums, showArtist = false, strip = false, gridStyle = null }) {
  const { index, savingIds, onSave, onOpenAlbum } = useCatalog()
  return (
    <ul className={`${strip ? STRIP : gridStyle ? 'p-0 m-0 grid' : GRID} list-none`} style={strip ? undefined : gridStyle ?? undefined}>
      {albums.map(album => {
        const owned = isInLibrary(index, album)
        const meta = [showArtist ? artistNames(album).join(', ') : null, yearOf(album), formatAlbumType(album.album_type)]
          .filter(Boolean)
          .join(' · ')
        return (
          <li key={album.service_id} data-testid={`spotify-album-${album.service_id}`} className="min-w-0">
            <div
              role="button"
              tabIndex={0}
              className="cursor-pointer active:opacity-80"
              onClick={() => onOpenAlbum(album.service_id, album)}
              onKeyDown={e => { if (e.key === 'Enter') onOpenAlbum(album.service_id, album) }}
            >
              <div className="relative aspect-square rounded-[3px] overflow-hidden bg-surface-2">
                <CoverImage url={album.image_url} name={album.name} display={200} />
                {!strip && <SaveMark album={album} owned={owned} saving={savingIds.has(album.service_id)} onSave={onSave} />}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-text truncate">{album.name}</div>
              <div className="text-xs text-text-dim truncate">{meta}</div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
