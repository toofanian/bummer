import { albumArtProps, decodeAhead } from '../../lib/albumArt'
import { isInLibrary } from '../../lib/catalog'
import { yearOf, artistNames } from '../../lib/libraryGroups'
import { formatAlbumType } from '../../utils/albumDetails'
import { CheckIcon, PlusIcon } from '../icons'
import Spinner from '../ui/Spinner'
import NoCover from '../ui/NoCover'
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
 * Albums from Spotify (#365): a grid of covers. Albums already in the
 * library have a check; the rest a + that adds them. A tap opens the album.
 */
export default function SpotifyAlbumGrid({ albums, showArtist = false }) {
  const { index, savingIds, onSave, onOpenAlbum } = useCatalog()
  return (
    <ul className="grid grid-cols-2 min-[520px]:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3 gap-y-4 list-none p-0 m-0">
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
                {album.image_url
                  ? <img ref={decodeAhead} {...albumArtProps(album.image_url, 200, 640)} alt="" className="w-full h-full object-cover" />
                  : <NoCover name={album.name} className="w-full h-full" />}
                <SaveMark album={album} owned={owned} saving={savingIds.has(album.service_id)} onSave={onSave} />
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
