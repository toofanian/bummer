import { useEffect, useState } from 'react'
import { apiFetch } from '../../api'
import { jsonOrThrow } from '../../errors'
import { readHomeCache, writeHomeCache } from '../../homeCache'
import { albumArtProps } from '../../lib/albumArt'
import NoCover from '../ui/NoCover'

const SOURCES = [
  { id: 'added', label: 'Added', key: 'recently_added' },
  { id: 'played', label: 'Played', key: 'recently_played' },
]
const SIZE = 52

// A strip along the bottom of Tags (#354): the albums you added or played
// lately, to tag while they're on your mind. It brings back the old
// Collections prompt bar. A tap opens the tag picker for that album; albums
// that already have tags are dimmed under their tag count, so the untagged
// ones stand out. Uses Home's data (and its cache, so it shows at once).
export default function TagPrompt({ session, active = true, albumCollectionMap = {}, onEditTags }) {
  const userId = session?.user?.id ?? null
  const [data, setData] = useState(() => readHomeCache(userId))
  const [source, setSource] = useState('added')

  useEffect(() => {
    if (!active) return
    let cancelled = false
    apiFetch('/home', { background: true }, session)
      .then(jsonOrThrow)
      .then(d => { if (!cancelled) setData(writeHomeCache(userId, d)) })
      .catch(() => {}) // background: keep what is shown
    return () => { cancelled = true }
  }, [active])  // eslint-disable-line react-hooks/exhaustive-deps

  const lists = Object.fromEntries(SOURCES.map(s => [s.id, data?.[s.key] ?? []]))
  if (lists.added.length === 0 && lists.played.length === 0) return null
  const albums = lists[source]

  return (
    <div data-testid="tag-prompt" className="flex-shrink-0 flex items-center gap-1 border-t border-border bg-surface">
      {/* One button: a tap anywhere on it switches between the two. The new
          word fades up as the other fades down; it skips the press dim, which
          flashed both words at once. */}
      <button
        type="button"
        aria-label={source === 'added' ? 'Showing recently added, tap for recently played' : 'Showing recently played, tap for recently added'}
        onClick={() => setSource(s => (s === 'added' ? 'played' : 'added'))}
        className="flex-shrink-0 self-stretch flex flex-col justify-center pl-3 pr-2 bg-transparent border-none rounded-none hover:bg-transparent active:opacity-100"
      >
        {SOURCES.map(s => (
          <span
            key={s.id}
            className={`h-7 flex items-center text-[13px] font-display uppercase tracking-[0.03em] leading-none transition-colors duration-200 ${source === s.id ? 'text-text' : 'text-text-dim'}`}
          >
            <span className={`border-b-2 pb-0.5 transition-colors duration-200 ${source === s.id ? 'border-accent' : 'border-transparent'}`}>{s.label}</span>
          </span>
        ))}
      </button>
      <ul
        aria-label="Albums to tag"
        className="flex-1 min-w-0 m-0 list-none flex gap-2 px-2 py-2 overflow-x-auto overflow-y-hidden overscroll-x-contain"
      >
        {albums.map(album => {
          const count = (albumCollectionMap[album.service_id] ?? []).length
          return (
            <li key={album.service_id} className="flex-shrink-0">
              <button
                type="button"
                aria-label={`Tag ${album.name}`}
                title={album.name}
                onClick={e => onEditTags?.(album, e.currentTarget)}
                className="relative block p-0 bg-transparent border-none rounded-sm overflow-hidden"
                style={{ width: SIZE, height: SIZE }}
              >
                {album.image_url
                  ? <img {...albumArtProps(album.image_url, SIZE, 300)} alt="" className="block object-cover" style={{ width: SIZE, height: SIZE }} />
                  : <NoCover className="w-full h-full" />}
                {count > 0 && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-white text-[15px] font-bold">{count}</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
