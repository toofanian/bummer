import { albumArtProps } from '../lib/albumArt'

const FAN_SIZE = 5

// The Genres or Decades index (#260), laid out like walking the floor of a
// record store: one row per bin, its name set large like the sign over the
// crate, and a few covers fanned out the way records lean in a bin. Tap a
// row to flip through it. No cards, counts or controls.
export default function BuiltInBins({ bins, loading = false, onOpen, emptyMessage }) {
  if (loading && bins.length === 0) {
    return (
      <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
        <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain" data-testid="built-in-bins">
      {bins.length === 0 ? (
        <p className="p-4 text-sm text-text-dim italic">{emptyMessage}</p>
      ) : (
        <ul className="m-0 p-0 list-none md:max-w-5xl md:mx-auto md:px-6">
          {bins.map(bin => {
            const withArt = bin.albums.filter(a => a.image_url)
            const fan = (withArt.length ? withArt : bin.albums).slice(0, FAN_SIZE)
            return (
              <li key={bin.id} className="border-b border-border">
                <button
                  type="button"
                  data-testid="bin-row"
                  aria-label={`Open ${bin.name}`}
                  onClick={() => onOpen(bin)}
                  className="group w-full flex items-center gap-4 bg-transparent border-none px-4 md:px-2 py-5 md:py-7 cursor-pointer text-left hover:bg-hover transition-colors duration-150"
                >
                  <span className={`flex-1 min-w-0 text-2xl md:text-4xl font-bold font-mono ${bin.kind === 'decade' ? '' : 'uppercase '}tracking-wider leading-tight text-text break-words`}>
                    {bin.name}
                  </span>
                  <span data-testid="bin-fan" aria-hidden="true" className="flex-shrink-0 flex items-center pr-1">
                    {fan.map((album, i) => (
                      <span
                        key={album.service_id}
                        className={`block size-14 md:size-24 rounded shadow-md ring-1 ring-black/10 overflow-hidden bg-surface-2 ${i > 0 ? '-ml-9 md:-ml-16' : ''}`}
                        style={{ zIndex: FAN_SIZE - i, transform: `rotate(${(i - (fan.length - 1) / 2) * 3}deg)` }}
                      >
                        {album.image_url && (
                          <img
                            {...albumArtProps(album.image_url, 96)}
                            loading="lazy"
                            decoding="async"
                            alt=""
                            className="w-full h-full object-cover block"
                          />
                        )}
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
