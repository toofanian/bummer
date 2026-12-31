import { useEffect, useMemo, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { gridStyle as libraryGridStyle } from '../../lib/libraryGrid'
import ArtistProfileImage from '../ArtistProfileImage'
import { ChevronIcon, InfoIcon } from '../icons'
import { CoverGridSkeleton, RowsSkeleton } from '../ui/Skeleton'
import { isInLibrary } from '../../lib/catalog'
import { yearOf, artistNames } from '../../lib/libraryGroups'
import { CheckIcon, PlusIcon } from '../icons'
import Spinner from '../ui/Spinner'
import CoverImage from '../ui/CoverImage'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'
import { useCatalog } from './CatalogContext'
import { LOADER, SEARCH_NAME, cachedAnswer, runLoad } from './searchMoreAnswers'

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

// List view: one row per album, with + (or a check) at the end.
function AlbumRows({ albums }) {
  const { index, savingIds, onSave, onOpenAlbum } = useCatalog()
  return (
    <ul className="list-none p-0 m-0">
      {albums.map(album => {
        const owned = isInLibrary(index, album)
        const saving = savingIds.has(album.service_id)
        return (
          <li key={album.service_id} data-testid={`spotify-album-${album.service_id}`}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onOpenAlbum(album.service_id, album)}
              onKeyDown={e => { if (e.key === 'Enter') onOpenAlbum(album.service_id, album) }}
              className="grid grid-cols-[40px_minmax(0,1fr)_40px_36px] items-center gap-3 h-[52px] md:h-[50px] border-b border-border cursor-pointer hover:bg-hover active:bg-selected"
            >
              <span className="relative w-10 h-10 flex-shrink-0 rounded-[2px] overflow-hidden bg-surface-2">
                <CoverImage url={album.image_url} name={album.name} display={80} />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-semibold text-[15px] md:text-[13px] text-text">{album.name}</span>
                <span className="block truncate text-text-dim mt-0.5 text-[13px] md:text-xs">{[artistNames(album).join(', '), album.label].filter(Boolean).join(' · ')}</span>
              </span>
              <span data-testid="album-year" className="tabular-nums text-text-dim text-[13px] md:text-xs text-right">{yearOf(album) ?? '—'}</span>
              {owned ? (
                <span aria-label={`${album.name} is in your library`} className="w-9 h-9 flex items-center justify-center text-accent"><CheckIcon size={14} /></span>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  aria-label={saving ? `Adding ${album.name} to library` : `Add ${album.name} to library`}
                  title="Add to library"
                  onClick={e => { e.stopPropagation(); onSave(album) }}
                  className="w-9 h-9 p-0 flex items-center justify-center rounded-full bg-transparent border border-solid border-border text-text cursor-pointer hover:bg-hover disabled:cursor-default"
                >
                  {saving ? <Spinner size={14} label="" /> : <PlusIcon size={14} />}
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// Grid view for artists and labels: a picture with the name under it.
function NameTiles({ items, kind, onOpen, style }) {
  return (
    <ul className="list-none p-0 m-0 grid" style={style}>
      {items.map(item => (
        <li key={item.id ?? item.name} className="min-w-0">
          <button type="button" onClick={() => onOpen(item)} className="w-full p-0 bg-transparent border-none rounded-none text-center cursor-pointer active:opacity-80 hover:bg-transparent">
            <span className={`block aspect-square overflow-hidden bg-surface-2 ${kind === 'artists' ? 'rounded-full' : 'rounded'}`}>
              {kind === 'artists' && (item.image_url
                ? <img src={item.image_url} alt="" className="w-full h-full object-cover block" />
                : <span className="w-full h-full flex items-center justify-center text-text-dim font-display text-3xl">{item.name.charAt(0).toUpperCase()}</span>)}
            </span>
            <span className="block pt-1 text-xs font-semibold text-text truncate">{item.name}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Library search, after your own matches (#397): more of the open tab's kind
 * (albums, artists or labels) from the connected service's catalogue
 * ("More on Spotify"), or from MusicBrainz with no service ("More music").
 * Anything already in the library is left out, so nothing shows twice.
 * `ownLabels`: the library's label names, for the Labels tab.
 */
export default function SearchMore({ kind, query, ownLabels = [], viewMode = 'list' }) {
  const { more, index, libraryArtists, onOpenArtist, onOpenLabel } = useCatalog()
  const text = query.trim()
  const load = more?.[LOADER[kind]] ?? null
  const [ownState, setState] = useState({ status: 'idle', text: '', items: [] })
  // An answer already in for this text shows at once (switching tabs back).
  const ready = text ? cachedAnswer(load, text) : undefined
  const state = ready ? { status: 'done', text, items: ready } : ownState
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!text || !load) return undefined
    if (cachedAnswer(load, text)) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      // The last answer stays on screen (dimmed) until this one comes.
      setState(s => ({ ...s, status: 'loading' }))
      runLoad(load, text).then(
        items => { if (!cancelled) setState({ status: 'done', text, items: items ?? [] }) },
        () => { if (!cancelled) setState({ status: 'error', text, items: [] }) },
      )
    }, DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [text, load, attempt])

  const ownArtists = useMemo(() => new Set([...(libraryArtists ?? [])].map(lower)), [libraryArtists])
  const ownLabelSet = useMemo(() => new Set(ownLabels.map(lower)), [ownLabels])

  // Tiles follow the library grid's columns (#487), measured like it.
  const isMobile = useIsMobile()
  const [width, setWidth] = useState(0)
  const [el, setEl] = useState(null)
  useEffect(() => {
    if (!el) return undefined
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measures the DOM element
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  const tiles = libraryGridStyle(width, isMobile)

  if (!more || !text) return null
  const heading = <SearchHeading>{more.name ? `More on ${more.name}` : 'More music'}</SearchHeading>

  if (!load) {
    return (
      <section className="pb-10">
        {heading}
        <div
          role="note"
          className="flex items-start gap-2.5 mx-1 my-2 px-3 py-2.5 rounded-lg bg-surface-2 border border-border text-sm text-text-dim"
        >
          <span className="shrink-0 mt-px text-text-dim"><InfoIcon size={16} /></span>
          <span>{SEARCH_NAME[kind] ?? 'This'} search is not supported by {more.name}.</span>
        </div>
      </section>
    )
  }

  // Titles and names only (#486): the service's search also matches other
  // fields (an album search finds artists), so keep what holds the text.
  const needle = lower(state.text)
  const items = state.items.filter(item => {
    if (!lower(item.name).includes(needle)) return false
    if (kind === 'albums') return !isInLibrary(index, item)
    if (kind === 'artists') return !ownArtists.has(lower(item.name))
    return !ownLabelSet.has(lower(item.name))
  })
  const grid = viewMode === 'grid'
  const open = item => (kind === 'artists' ? onOpenArtist({ id: item.id, name: item.name }) : onOpenLabel(item.name))
  const failed = state.status === 'error' && state.text === text
  const fresh = state.status === 'done' && state.text === text
  const stale = !fresh && !failed && items.length > 0

  return (
    <section ref={setEl} className="pb-10">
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
        <div data-testid="search-more-loading" data-view={viewMode}>
          {grid
            ? <CoverGridSkeleton count={6} className="grid" style={tiles} />
            : <RowsSkeleton count={4} cover={kind === 'albums' ? 40 : 44} className="px-1 py-2 flex flex-col gap-3" />}
        </div>
      )}
      {(fresh || stale) && (
        <div
          data-testid={stale ? 'search-more-stale' : 'search-more-results'}
          data-view={viewMode}
          aria-busy={stale ? 'true' : undefined}
          className={`${grid ? '' : 'px-1'} transition-opacity duration-150 ${stale ? 'opacity-40' : ''}`}
        >
          {fresh && items.length === 0 && <p className="px-1 py-3 text-sm text-text-dim m-0">Nothing more for “{text}”.</p>}
          {kind === 'albums' && items.length > 0 && (grid ? <SpotifyAlbumGrid albums={items} showArtist gridStyle={tiles} /> : <AlbumRows albums={items} />)}
          {kind !== 'albums' && items.length > 0 && grid && <NameTiles items={items} kind={kind} onOpen={open} style={tiles} />}
          {kind !== 'albums' && items.length > 0 && !grid && (
            <ul className="list-none p-0 m-0">
              {items.map(item => (
                <Row
                  key={item.id ?? item.name}
                  title={item.name}
                  art={kind === 'artists'
                    ? <ArtistProfileImage name={item.name} imageUrl={item.image_url} size={44} />
                    : <span className="w-11 h-11 rounded bg-surface-2 flex-shrink-0" aria-hidden="true" />}
                  onClick={() => open(item)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
