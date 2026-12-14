import { useRef } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'
import { ArtistLinks } from './MobileAlbumCard'
import { formatReleaseDate, formatAlbumType, totalDurationMs, formatTotalLength } from '../utils/albumDetails'

// Dragging the grab handle down this far (px) closes the sheet on phone.
const DRAG_CLOSE_PX = 80

function formatDay(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

function Row({ label, children, testId }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-20 flex-shrink-0 text-text-dim">{label}</dt>
      <dd className="flex-1 min-w-0 text-text" data-testid={testId}>{children}</dd>
    </div>
  )
}

function SectionTitle({ children }) {
  return <h3 className="text-xs font-semibold tracking-wider uppercase text-text-dim mt-5 mb-1">{children}</h3>
}

/**
 * Album details: bottom sheet below md, right side panel at md and up.
 * tracks / stats are null while they load.
 */
export default function AlbumDetailsSheet({
  album,
  tracks,
  stats,
  collections = [],
  folders = [],
  onClose,
  onPlayTrack,
  onArtistClick,
  onOpenCollection,
}) {
  const dragStartY = useRef(null)

  function handleDragStart(e) {
    dragStartY.current = e.clientY
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function handleDragEnd(e) {
    if (dragStartY.current == null) return
    const dy = e.clientY - dragStartY.current
    dragStartY.current = null
    if (dy > DRAG_CLOSE_PX) onClose()
  }

  const artistNames = (album.artists || []).map(a => (typeof a === 'string' ? a : a.name))
  const released = formatReleaseDate(album.release_date, album.release_date_precision)
  const type = formatAlbumType(album.album_type)
  const trackCount = album.total_tracks ?? tracks?.length
  const length = formatTotalLength(totalDurationMs(tracks))
  const added = formatDay(album.added_at)
  const lastPlayed = formatDay(stats?.last_played_at)

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-testid="album-details-backdrop"
          className="fixed inset-0 z-[400] bg-black/40"
        />
        <DialogPrimitive.Popup
          className="album-details-sheet fixed z-[401] flex flex-col bg-surface text-text outline-none shadow-2xl
            inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl
            md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:max-h-none md:w-[400px] md:rounded-none md:border-l md:border-border"
        >
          <div
            data-testid="album-details-handle"
            className="md:hidden flex justify-center pt-2 pb-1 touch-none cursor-grab"
            onPointerDown={handleDragStart}
            onPointerUp={handleDragEnd}
            onPointerCancel={() => { dragStartY.current = null }}
          >
            <span className="block w-10 h-1 rounded-full bg-border" />
          </div>

          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute top-3 right-3 z-10 bg-transparent border-none text-text-dim hover:text-text cursor-pointer p-1.5 rounded"
          >
            <XIcon size={18} />
          </DialogPrimitive.Close>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-2 md:pt-6">
            <div className="flex gap-4 items-end pr-8">
              {album.image_url
                ? <img src={album.image_url} alt={album.name} className="w-24 h-24 md:w-28 md:h-28 rounded-md object-cover flex-shrink-0" />
                : <div className="w-24 h-24 md:w-28 md:h-28 rounded-md bg-surface-2 flex-shrink-0" />}
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-lg font-bold leading-tight text-text">{album.name}</DialogPrimitive.Title>
                <p className="text-sm text-text-dim mt-1">
                  <ArtistLinks artists={artistNames} onArtistClick={onArtistClick} />
                </p>
              </div>
            </div>

            <SectionTitle>About</SectionTitle>
            <dl>
              {released && <Row label="Released">{released}</Row>}
              {album.label && <Row label="Label">{album.label}</Row>}
              {type && <Row label="Type">{type}</Row>}
              {trackCount != null && (
                <Row label="Tracks" testId="album-tracks-summary">
                  {trackCount} {trackCount === 1 ? 'track' : 'tracks'}{length ? ` · ${length}` : ''}
                </Row>
              )}
            </dl>
            {album.copyright && (
              <p data-testid="album-copyright" className="text-xs text-text-dim mt-2">{album.copyright}</p>
            )}

            <SectionTitle>Your library</SectionTitle>
            <dl>
              {added && <Row label="Added">{added}</Row>}
              {stats && (
                <Row label="Plays" testId="album-plays">
                  {stats.play_count}{lastPlayed ? ` · last ${lastPlayed}` : ''}
                </Row>
              )}
              {(collections.length > 0 || folders.length > 0) && (
                <Row label="In">
                  <div className="flex flex-wrap gap-1.5">
                    {collections.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        className="px-2.5 py-1 rounded-full bg-surface-2 border border-border text-xs text-text cursor-pointer hover:border-accent"
                        onClick={() => onOpenCollection(c.id)}
                      >
                        {c.name}
                      </button>
                    ))}
                    {folders.map(f => (
                      <span key={f.id} className="px-2.5 py-1 rounded-full border border-dashed border-border text-xs text-text-dim">
                        {f.name}
                      </span>
                    ))}
                  </div>
                </Row>
              )}
            </dl>

            <SectionTitle>Tracks</SectionTitle>
            {tracks == null ? (
              <p className="text-xs text-text-dim py-2">Loading tracks…</p>
            ) : (
              <ol className="-mx-5">
                {tracks.map(t => (
                  <li
                    key={t.service_id || t.track_number}
                    className="flex items-center gap-2.5 px-5 py-2.5 min-h-11 cursor-pointer border-t border-border hover:bg-hover active:bg-selected"
                    onClick={() => onPlayTrack(`spotify:track:${t.service_id}`)}
                  >
                    <span className="text-xs text-text-dim w-5 text-right flex-shrink-0">{t.track_number}</span>
                    <span className="text-sm text-text flex-1 min-w-0 truncate">{t.name}</span>
                    <span className="text-xs text-text-dim flex-shrink-0">{t.duration}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
