import { useState } from 'react'
import AlbumTable from './AlbumTable'
import { pickRandomAlbum, plural } from '../lib/libraryGroups'

// Shared page for one group of albums (a label, an artist…): header with
// art, name, menu and stats; Play a random album / Make a collection; a
// segmented view control; and the albums, in sections or as one table.
export default function GroupPage({
  name,
  italic = false,
  art = null,
  menu = null,
  stats = [],
  statsTestId,
  albums,
  listenCounts = {},
  onBack,
  onPlay,
  onMakeCollection,
  onOpenCollection,
  views,
  view,
  onViewChange,
  viewsLabel,
  sections,
  sectionTestId,
  tableProps = {},
}) {
  const [created, setCreated] = useState(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState(false)

  function playRandom() {
    const album = pickRandomAlbum(albums, listenCounts)
    if (album) onPlay(album.service_id)
  }

  async function makeCollection() {
    if (!onMakeCollection || creating) return
    setCreating(true)
    setCreateError(false)
    try {
      const col = await onMakeCollection(name, albums.map(a => a.service_id))
      if (col) setCreated(col)
      else setCreateError(true)
    } catch {
      setCreateError(true)
    } finally {
      setCreating(false)
    }
  }

  const table = list => (
    <AlbumTable
      albums={list}
      loading={false}
      onPlay={onPlay}
      listenCounts={listenCounts}
      {...tableProps}
    />
  )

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
          {art}
          <h2 className={`text-base font-semibold flex-1 min-w-0 truncate ${italic ? 'italic' : ''}`}>{name}</h2>
          {menu}
        </div>
        <div data-testid={statsTestId} className="flex flex-wrap gap-x-2 text-xs text-text-dim">
          {stats.map((s, i) => <span key={i}>{i > 0 ? `· ${s}` : s}</span>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn} onClick={playRandom} disabled={albums.length === 0}>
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
        <div className="flex gap-1" role="group" aria-label={viewsLabel}>
          {views.map(v => (
            <button
              key={v.value}
              aria-pressed={view === v.value}
              className="px-3 py-1 text-xs rounded-full border-none cursor-pointer bg-transparent text-text-dim aria-pressed:bg-text aria-pressed:text-bg"
              onClick={() => onViewChange(v.value)}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        {sections == null
          ? table(albums)
          : sections.map(s => (
            <section key={s.title}>
              <h3
                data-testid={sectionTestId}
                className="px-4 pt-4 pb-1 text-sm font-semibold text-text flex items-baseline gap-2"
              >
                <span>{s.title}</span>
                <span className="text-xs font-normal text-text-dim">{plural(s.albums.length, 'album')}</span>
              </h3>
              {table(s.albums)}
            </section>
          ))}
      </div>
    </div>
  )
}
