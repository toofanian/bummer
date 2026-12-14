import { useState, useMemo } from 'react'
import AlbumTable from './AlbumTable'
import LabelActionsMenu from './LabelActionsMenu'
import CoverMosaic from './CoverMosaic'
import {
  labelStats,
  formatEra,
  pickRandomAlbum,
  groupAlbumsByArtist,
  groupAlbumsByYear,
} from '../lib/labels'

const VIEW_KEY = 'bummer.labelPageView'
const VIEWS = [
  { value: 'artist', label: 'By artist' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'all', label: 'All' },
]

function readView() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (VIEWS.some(x => x.value === v)) return v
  } catch { /* ignore */ }
  return 'artist'
}

function plural(n, word) {
  return `${n} ${n === 1 ? word : `${word}s`}`
}

function groupAlbumsByRawLabel(albums) {
  const map = new Map()
  for (const a of albums) {
    const name = (a.label ?? '').trim().replace(/\s+/g, ' ') || 'Unknown'
    if (!map.has(name)) map.set(name, [])
    map.get(name).push(a)
  }
  return [...map.entries()]
    .map(([name, albums]) => ({ name, albums }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export default function LabelPage({
  group,
  allGroups,
  listenCounts = {},
  onBack,
  onPlay,
  onRename,
  onMerge,
  onUndoAlias,
  onMakeCollection,
  onOpenCollection,
  ...tableProps
}) {
  const [view, setViewState] = useState(readView)
  const [created, setCreated] = useState(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState(false)

  const isSingletons = group.kind === 'singletons'
  const stats = useMemo(() => labelStats(group, listenCounts), [group, listenCounts])
  const era = formatEra(stats.eraStart, stats.eraEnd)

  function setView(v) {
    setViewState(v)
    try { localStorage.setItem(VIEW_KEY, v) } catch { /* ignore */ }
  }

  function playRandom() {
    const album = pickRandomAlbum(group.albums, listenCounts)
    if (album) onPlay(album.service_id)
  }

  async function makeCollection() {
    if (!onMakeCollection || creating) return
    setCreating(true)
    setCreateError(false)
    try {
      const col = await onMakeCollection(group.name, group.albums.map(a => a.service_id))
      if (col) setCreated(col)
      else setCreateError(true)
    } catch {
      setCreateError(true)
    } finally {
      setCreating(false)
    }
  }

  const sections = useMemo(() => {
    if (view === 'all') return null
    if (view === 'timeline') {
      return groupAlbumsByYear(group.albums).map(s => ({ title: s.year, albums: s.albums }))
    }
    const byX = isSingletons ? groupAlbumsByRawLabel(group.albums) : groupAlbumsByArtist(group.albums)
    return byX.map(s => ({ title: s.name, albums: s.albums }))
  }, [view, group.albums, isSingletons])

  const table = albums => (
    <AlbumTable
      albums={albums}
      loading={false}
      onPlay={onPlay}
      listenCounts={listenCounts}
      {...tableProps}
    />
  )

  const views = isSingletons
    ? VIEWS.map(v => (v.value === 'artist' ? { ...v, label: 'By label' } : v))
    : VIEWS

  const btn = 'px-3 py-1.5 text-sm rounded-full border border-border bg-transparent text-text cursor-pointer hover:bg-hover disabled:opacity-50'

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 pt-2 pb-3 border-b border-border bg-surface flex-shrink-0 flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <button
            className="text-sm text-text-dim transition-colors duration-150 hover:text-text bg-transparent border-none cursor-pointer"
            onClick={onBack}
          >
            ← Back
          </button>
          <h2 className={`text-base font-semibold flex-1 min-w-0 truncate ${group.kind === 'label' ? '' : 'italic'}`}>{group.name}</h2>
          {group.kind === 'label' && (
            <LabelActionsMenu
              group={group}
              allGroups={allGroups}
              onRename={onRename}
              onMerge={onMerge}
              onUndoAlias={onUndoAlias}
            />
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="w-16 h-16 rounded overflow-hidden flex-shrink-0">
            <CoverMosaic covers={group.albums.map(a => ({ key: a.service_id, src: a.image_url, alt: a.name }))} />
          </div>
          <div data-testid="label-stats" className="flex flex-wrap gap-x-2 text-xs text-text-dim">
          <span>{plural(stats.albums, 'album')}</span>
          <span>· {plural(stats.artists, 'artist')}</span>
          {era && <span>· {era}</span>}
          <span>· {plural(stats.plays, 'play')}</span>
          {stats.topArtist && <span>· Top: {stats.topArtist}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn} onClick={playRandom} disabled={group.albums.length === 0}>
            Play a random album
          </button>
          {onMakeCollection && (
            <button className={btn} onClick={makeCollection} disabled={creating}>
              Make a collection
            </button>
          )}
          {created && (
            <span className="text-xs text-text-dim">
              Created “{created.name}”
              {onOpenCollection && (
                <button
                  className="ml-2 text-xs font-semibold text-text bg-transparent border-none cursor-pointer underline"
                  onClick={() => onOpenCollection(created)}
                  aria-label="Open collection"
                >
                  Open
                </button>
              )}
            </span>
          )}
          {createError && <span className="text-xs text-red-500">Couldn’t create collection</span>}
        </div>
        <div className="flex gap-1" role="group" aria-label="Label page view">
          {views.map(v => (
            <button
              key={v.value}
              aria-pressed={view === v.value}
              className="px-3 py-1 text-xs rounded-full border-none cursor-pointer bg-transparent text-text-dim aria-pressed:bg-text aria-pressed:text-bg"
              onClick={() => setView(v.value)}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        {sections === null
          ? table(group.albums)
          : sections.map(s => (
            <section key={s.title}>
              <h3
                data-testid="label-section-header"
                className="px-4 pt-4 pb-1 text-sm font-semibold text-text flex items-baseline gap-2"
              >
                {s.title}
                <span className="text-xs font-normal text-text-dim">{plural(s.albums.length, 'album')}</span>
              </h3>
              {table(s.albums)}
            </section>
          ))}
      </div>
    </div>
  )
}
