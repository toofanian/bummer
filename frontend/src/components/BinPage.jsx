import { useMemo } from 'react'
import { albumArtProps } from '../lib/albumArt'
import { binSections } from '../lib/builtInCollections'
import NowPlayingBadge from './NowPlayingBadge'

// A built-in Genres or Decades bin (#260), laid out like flipping through a
// record-store bin: divider cards (artist initial, or year) and big covers in
// a fixed filing order. Nothing to sort, edit or reorder. Tap a record to
// play it.
export default function BinPage({ bin, onBack, onPlay, playingId = null, playbackPaused = false }) {
  const sections = useMemo(() => binSections(bin), [bin])

  return (
    <div className="flex flex-col flex-1 overflow-hidden" data-testid="bin-page">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border bg-surface flex-shrink-0 min-h-11">
        <button
          type="button"
          className="tap-target flex-shrink-0 bg-transparent border-none text-sm text-text-dim transition-colors duration-150 hover:text-text cursor-pointer"
          onClick={onBack}
        >
          ← Back
        </button>
        <h1 className="m-0 flex-1 min-w-0 text-base font-semibold normal-case tracking-normal text-text truncate">{bin.name}</h1>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 md:pb-6">
        {sections.map((section, i) => (
          <section key={`${section.title}-${i}`} className="px-3 pt-4">
            <h2
              data-testid="bin-divider"
              className="m-0 mb-2 inline-block rounded-t-md bg-surface-2 border border-border border-b-0 px-3 py-0.5 text-sm font-bold font-mono tracking-wider text-text"
            >
              {section.title}
            </h2>
            <div className="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-x-2 gap-y-3 border-t border-border pt-3">
              {section.albums.map(album => {
                const artists = (album.artists || []).join(', ')
                const isPlaying = playingId != null && album.service_id === playingId
                return (
                  <button
                    key={album.service_id}
                    type="button"
                    data-testid="bin-record"
                    aria-label={`Play ${album.name} by ${artists}`}
                    onClick={() => onPlay(album.service_id)}
                    className="group flex flex-col text-left bg-transparent border-none p-0 cursor-pointer min-w-0"
                  >
                    <div className={`relative w-full rounded-md${isPlaying ? ' now-playing-art' : ''}`}>
                      {album.image_url ? (
                        <img
                          {...albumArtProps(album.image_url, '(max-width: 768px) 33vw, 12vw')}
                          loading="lazy"
                          decoding="async"
                          alt=""
                          className="w-full aspect-square rounded-md object-cover block transition-[filter] duration-150 group-hover:brightness-110"
                        />
                      ) : (
                        <div className="w-full aspect-square rounded-md bg-surface-2" />
                      )}
                      {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-1.5 right-1.5" />}
                    </div>
                    <span className="mt-1.5 text-xs font-medium text-text leading-snug line-clamp-1 break-words">{album.name}</span>
                    <span className="text-xs text-text-dim leading-snug line-clamp-1 break-words">{artists}</span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
