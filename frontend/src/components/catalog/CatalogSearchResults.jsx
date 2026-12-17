import { useEffect, useState } from 'react'
import ArtistProfileImage from '../ArtistProfileImage'
import { ChevronIcon } from '../icons'
import Spinner from '../ui/Spinner'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'
import { useCatalog } from './CatalogContext'

const DEBOUNCE_MS = 350
const MAX_LABELS = 5

function Heading({ children }) {
  return <h3 className="text-[12px] font-mono font-semibold tracking-[0.08em] uppercase text-text-dim mt-5 mb-1.5">{children}</h3>
}

function Row({ art, title, sub, subAccent = false, onClick }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-3 py-2 min-h-14 border-0 border-b border-solid border-border bg-transparent rounded-none text-left cursor-pointer hover:bg-hover active:bg-selected"
      >
        {art}
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-text truncate">{title}</span>
          <span className={`block text-xs truncate ${subAccent ? 'text-accent' : 'text-text-dim'}`}>{sub}</span>
        </span>
        <span className="text-text-dim pr-1"><ChevronIcon size={12} /></span>
      </button>
    </li>
  )
}

/**
 * Library search with the Spotify switch on (#365): artists and albums from
 * Spotify search, and labels: the library's own that match, plus Spotify's
 * albums on a label of that name (Spotify can't search labels by name).
 */
export default function CatalogSearchResults({ query, labels = [] }) {
  const { catalog, libraryArtists, onOpenArtist, onOpenLabel } = useCatalog()
  const text = query.trim()
  const [state, setState] = useState({ status: 'idle', text: '', artists: [], albums: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!text) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      setState(s => ({ ...s, status: 'loading' }))
      catalog.search(text).then(
        res => { if (!cancelled) setState({ status: 'done', text, artists: res.artists ?? [], albums: res.albums ?? [] }) },
        () => { if (!cancelled) setState({ status: 'error', text, artists: [], albums: [] }) },
      )
    }, DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [text, catalog, attempt])

  if (!text) return <p className="py-6 text-sm text-text-dim">Search Spotify for an album, artist or label.</p>

  const lower = text.toLowerCase()
  const matchingLabels = labels.filter(l => l.toLowerCase().includes(lower)).slice(0, MAX_LABELS)
  const fresh = state.text === text && state.status === 'done'

  return (
    <div className="pb-10">
      {state.status === 'error' && (
        <div className="py-6 text-sm text-text-dim">
          <p>Couldn't search Spotify.</p>
          <button
            type="button"
            onClick={() => setAttempt(n => n + 1)}
            className="mt-3 px-4 min-h-9 rounded-full border border-solid border-border bg-transparent text-text text-sm font-semibold cursor-pointer hover:bg-hover"
          >
            Try again
          </button>
        </div>
      )}
      {state.status !== 'error' && !fresh && (
        <div className="py-6 flex justify-center"><Spinner size={22} label="Searching Spotify" /></div>
      )}
      {fresh && state.artists.length > 0 && (
        <>
          <Heading>Artists</Heading>
          <ul className="list-none p-0 m-0">
            {state.artists.map(a => {
              const owned = libraryArtists.has(a.name)
              return (
                <Row
                  key={a.id}
                  art={<ArtistProfileImage name={a.name} imageUrl={a.image_url} size={44} />}
                  title={a.name}
                  sub={owned ? 'In your library' : 'Artist'}
                  subAccent={owned}
                  onClick={() => onOpenArtist({ id: a.id, name: a.name })}
                />
              )
            })}
          </ul>
        </>
      )}
      {fresh && state.albums.length > 0 && (
        <>
          <Heading>Albums</Heading>
          <SpotifyAlbumGrid albums={state.albums} showArtist />
        </>
      )}
      {fresh && !state.artists.length && !state.albums.length && (
        <p className="py-6 text-sm text-text-dim">Nothing on Spotify matches “{text}”.</p>
      )}
      <Heading>Labels</Heading>
      <ul className="list-none p-0 m-0">
        {matchingLabels.map(name => (
          <Row
            key={name}
            art={<span className="w-11 h-11 rounded bg-surface-2 flex-shrink-0" aria-hidden="true" />}
            title={name}
            sub="Label in your library"
            subAccent
            onClick={() => onOpenLabel(name)}
          />
        ))}
        <Row
          art={<span className="w-11 h-11 rounded bg-surface-2 flex-shrink-0" aria-hidden="true" />}
          title={`Albums on the label “${text}”`}
          sub="On Spotify"
          onClick={() => onOpenLabel(text)}
        />
      </ul>
    </div>
  )
}
