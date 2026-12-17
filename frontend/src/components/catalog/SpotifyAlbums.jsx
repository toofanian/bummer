import { useEffect, useMemo, useState } from 'react'
import { ALBUM_TYPES, filterByType } from '../../lib/catalog'
import { CoverGridSkeleton } from '../ui/Skeleton'
import SpotifyAlbumGrid from './SpotifyAlbumGrid'

function TypeChips({ value, onChange, types }) {
  return (
    <div role="radiogroup" aria-label="Album type" className="flex gap-1.5 flex-wrap">
      {ALBUM_TYPES.filter(t => t.value === 'all' || types.has(t.value)).map(t => {
        const on = value === t.value
        return (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(t.value)}
            className={`min-h-7 px-2.5 py-1 rounded-full text-xs border border-solid cursor-pointer ${
              on ? 'bg-text text-bg border-text hover:bg-text' : 'bg-transparent border-border text-text-dim hover:text-text hover:bg-hover'
            }`}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Loads a list of Spotify albums with load() and shows it (#365): a
 * skeleton while it loads, Try again if it fails, and type chips when the
 * list mixes albums, singles and compilations. onLoaded(count) reports the size.
 */
export default function SpotifyAlbums({ load, showArtist = false, emptyText = 'Nothing on Spotify.', onLoaded }) {
  const [state, setState] = useState({ status: 'loading', albums: [] })
  const [attempt, setAttempt] = useState(0)
  const [type, setType] = useState('all')

  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the loading state for a new request
    setState(s => (s.status === 'loading' ? s : { status: 'loading', albums: [] }))
    load().then(
      res => {
        if (cancelled) return
        const albums = res?.albums ?? []
        setState({ status: 'done', albums })
        onLoaded?.(albums.length)
      },
      () => { if (!cancelled) setState({ status: 'error', albums: [] }) },
    )
    return () => { cancelled = true }
    // onLoaded is a report, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, attempt])

  const types = useMemo(() => new Set(state.albums.map(a => a.album_type)), [state.albums])
  const shown = filterByType(state.albums, types.has(type) ? type : 'all')

  if (state.status === 'loading') {
    return <CoverGridSkeleton count={8} testId="spotify-albums-loading" className="grid grid-cols-2 min-[520px]:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3" />
  }
  if (state.status === 'error') {
    return (
      <div className="py-6 text-sm text-text-dim">
        <p>Couldn't load albums from Spotify.</p>
        <button
          type="button"
          onClick={() => setAttempt(n => n + 1)}
          className="mt-3 px-4 min-h-9 rounded-full border border-solid border-border bg-transparent text-text text-sm font-semibold cursor-pointer hover:bg-hover"
        >
          Try again
        </button>
      </div>
    )
  }
  if (!state.albums.length) return <p className="py-6 text-sm text-text-dim">{emptyText}</p>
  return (
    <div>
      {types.size > 1 && (
        <div className="mb-3"><TypeChips value={types.has(type) ? type : 'all'} onChange={setType} types={types} /></div>
      )}
      <SpotifyAlbumGrid albums={shown} showArtist={showArtist} />
    </div>
  )
}
