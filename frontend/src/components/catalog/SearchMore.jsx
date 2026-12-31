import { useEffect, useMemo, useState } from 'react'
import ArtistProfileImage from '../ArtistProfileImage'
import { ChevronIcon } from '../icons'
import { CoverGridSkeleton, RowsSkeleton } from '../ui/Skeleton'
import { isInLibrary } from '../../lib/catalog'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'
import { useCatalog } from './CatalogContext'

const DEBOUNCE_MS = 350
const lower = s => String(s ?? '').trim().toLowerCase()

export function SearchHeading({ children }) {
  return <h3 className="text-[12px] font-mono font-semibold tracking-[0.08em] uppercase text-text-dim mt-5 mb-1.5 px-1">{children}</h3>
}

function Row({ art, title, onClick }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-3 py-2 min-h-14 border-0 border-b border-solid border-border bg-transparent rounded-none text-left cursor-pointer hover:bg-hover active:bg-selected"
      >
        {art}
        <span className="flex-1 min-w-0 block text-sm font-semibold text-text truncate">{title}</span>
        <span className="text-text-dim pr-1"><ChevronIcon size={12} /></span>
      </button>
    </li>
  )
}

const LOADER = { albums: 'albums', artists: 'artists', labels: 'labels' }

/**
 * Library search, after your own matches (#397): more of the open tab's kind
 * (albums, artists or labels) from the connected service's catalogue
 * ("More on Spotify"), or from MusicBrainz with no service ("More music").
 * Anything already in the library is left out, so nothing shows twice.
 * `ownLabels`: the library's label names, for the Labels tab.
 */
export default function SearchMore({ kind, query, ownLabels = [] }) {
  const { more, index, libraryArtists, onOpenArtist, onOpenLabel } = useCatalog()
  const text = query.trim()
  const load = more?.[LOADER[kind]] ?? null
  const [state, setState] = useState({ status: 'idle', text: '', items: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!text || !load) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      // The last answer stays on screen (dimmed) until this one comes.
      setState(s => ({ ...s, status: 'loading' }))
      load(text).then(
        items => { if (!cancelled) setState({ status: 'done', text, items: items ?? [] }) },
        () => { if (!cancelled) setState({ status: 'error', text, items: [] }) },
      )
    }, DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [text, load, attempt])

  const ownArtists = useMemo(() => new Set([...(libraryArtists ?? [])].map(lower)), [libraryArtists])
  const ownLabelSet = useMemo(() => new Set(ownLabels.map(lower)), [ownLabels])

  if (!more || !text) return null
  const heading = <SearchHeading>{more.name ? `More on ${more.name}` : 'More music'}</SearchHeading>

  if (!load) {
    return (
      <section className="pb-10">
        {heading}
        <p className="px-1 py-3 text-sm text-text-dim">Not supported by {more.name}.</p>
      </section>
    )
  }

  const items = state.items.filter(item => {
    if (kind === 'albums') return !isInLibrary(index, item)
    if (kind === 'artists') return !ownArtists.has(lower(item.name))
    return !ownLabelSet.has(lower(item.name))
  })
  const failed = state.status === 'error' && state.text === text
  const fresh = state.status === 'done' && state.text === text
  const stale = !fresh && !failed && items.length > 0

  return (
    <section className="pb-10">
      {heading}
      {failed && (
        <div className="px-1 py-3 text-sm text-text-dim">
          <p className="m-0">Couldn't search right now.</p>
          <button
            type="button"
            onClick={() => setAttempt(n => n + 1)}
            className="mt-3 px-4 min-h-9 rounded-full border border-solid border-border bg-transparent text-text text-sm font-semibold cursor-pointer hover:bg-hover"
          >
            Try again
          </button>
        </div>
      )}
      {!failed && !fresh && !stale && (
        kind === 'albums'
          ? <CoverGridSkeleton count={6} testId="search-more-loading" className="grid grid-cols-2 min-[520px]:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3 gap-y-4 px-1" />
          : <RowsSkeleton count={4} cover={44} testId="search-more-loading" className="px-1 py-2 flex flex-col gap-3" />
      )}
      {(fresh || stale) && (
        <div
          data-testid={stale ? 'search-more-stale' : 'search-more-results'}
          aria-busy={stale ? 'true' : undefined}
          className={`px-1 transition-opacity duration-150 ${stale ? 'opacity-40' : ''}`}
        >
          {fresh && items.length === 0 && <p className="py-3 text-sm text-text-dim m-0">Nothing more for “{text}”.</p>}
          {kind === 'albums' && items.length > 0 && <SpotifyAlbumGrid albums={items} showArtist />}
          {kind !== 'albums' && items.length > 0 && (
            <ul className="list-none p-0 m-0">
              {items.map(item => (
                <Row
                  key={item.id ?? item.name}
                  title={item.name}
                  art={kind === 'artists'
                    ? <ArtistProfileImage name={item.name} imageUrl={item.image_url} size={44} />
                    : <span className="w-11 h-11 rounded bg-surface-2 flex-shrink-0" aria-hidden="true" />}
                  onClick={() => (kind === 'artists' ? onOpenArtist({ id: item.id, name: item.name }) : onOpenLabel(item.name))}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
