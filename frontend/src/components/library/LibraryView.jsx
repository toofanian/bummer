import { useMemo, useRef, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useStoredState } from '../../hooks/useStoredState'
import { ORGANIZE_OPTIONS, isOrganizeMode, organizeAlbums } from '../../lib/organize'
import { buildTagTree, filterAlbumsByTag, filterExists, filterName } from '../../lib/tagTree'
import { filterAlbums } from '../../filterAlbums'
import { ChevronIcon, GridIcon, ListIcon, PlusIcon, TagIcon, CheckIcon } from '../icons'
import BottomSheet from './BottomSheet'
import TagTree from './TagTree'
import LibraryAlbumList from './LibraryAlbumList'

// The tag filter lasts for the session (across tab switches), not across
// reloads: the Library always opens on All albums.
let sessionFilter = null
export function resetLibraryFilter() { sessionFilter = null }

const VIEW_MODES = [
  { value: 'list', label: 'List view', icon: ListIcon },
  { value: 'grid', label: 'Grid view', icon: GridIcon },
]
const isViewMode = v => v === 'list' || v === 'grid'

const smallCaps = 'font-mono text-[11px] font-semibold uppercase tracking-[0.14em]'

function ViewToggle({ value, onChange, size = 16 }) {
  return (
    <div role="radiogroup" aria-label="View" className="flex items-center gap-1">
      {VIEW_MODES.map(({ value: v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          aria-label={label}
          title={label}
          className={`tap-target w-7 h-7 p-0 flex items-center justify-center bg-transparent border-none rounded hover:bg-transparent ${value === v ? 'text-accent' : 'text-text-dim hover:text-text'}`}
          onClick={() => onChange(v)}
        >
          <Icon size={size} />
        </button>
      ))}
    </div>
  )
}

function OrganizeTabs({ value, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`${smallCaps} text-text-dim`}>Organize by</span>
      <div role="radiogroup" aria-label="Organize by" className="flex items-center gap-1">
        {ORGANIZE_OPTIONS.map(o => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.description}
            className={`${smallCaps} px-1.5 py-1 bg-transparent border-none rounded-none hover:bg-transparent ${
              value === o.value ? 'text-text underline decoration-accent decoration-2 underline-offset-[5px]' : 'text-text-dim hover:text-text'
            }`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function NewTagInput({ onCreate, onDone }) {
  const [name, setName] = useState('')
  return (
    <input
      autoFocus
      className="w-full !text-[13px] !py-1 mb-1"
      placeholder="New tag name"
      value={name}
      onChange={e => setName(e.target.value)}
      onBlur={onDone}
      onKeyDown={e => {
        if (e.key === 'Enter' && name.trim()) { onCreate(name.trim()); onDone() }
        else if (e.key === 'Escape') onDone()
      }}
    />
  )
}

/**
 * Library (#263): one album list. Tags and folders filter it (desktop:
 * sidebar tree; phone: a button that opens a sheet), "Organize by" groups and
 * sorts it, and it shows as dense rows or a grid of covers.
 */
export default function LibraryView({
  albums,
  folders = [],
  collections = [],
  collectionFoldersMap = {},
  albumCollectionMap = {},
  listenCounts = {},
  search = '',
  emptyMessage = 'No albums found.',
  playingId = null,
  playbackPaused = false,
  onOpenAlbum,
  onArtistClick,
  onLabelClick,
  onEditTags,
  onCreateTag,
}) {
  const isMobile = useIsMobile()
  const [filterState, setFilterState] = useState(sessionFilter)
  const [mode, setMode] = useStoredState('library_organize', isOrganizeMode, 'none')
  const [viewMode, setViewMode] = useStoredState('library_view_mode', isViewMode, 'list')
  const [sheet, setSheet] = useState(null) // 'tags' | 'organize' | null
  const [sheetTop, setSheetTop] = useState(null)
  const [creating, setCreating] = useState(false)
  const rowRef = useRef(null)

  // A filter whose folder or tag was deleted falls back to All albums.
  const filter = filterExists(filterState, folders, collections) ? filterState : null
  function setFilter(next) {
    sessionFilter = next
    setFilterState(next)
  }

  const tree = useMemo(() => buildTagTree(folders, collections, collectionFoldersMap), [folders, collections, collectionFoldersMap])
  const shown = useMemo(() => {
    const byTag = filterAlbumsByTag(albums, filter, folders, collectionFoldersMap, albumCollectionMap)
    return filterAlbums(byTag, search)
  }, [albums, filter, folders, collectionFoldersMap, albumCollectionMap, search])
  const groups = useMemo(() => organizeAlbums(shown, mode, listenCounts), [shown, mode, listenCounts])
  const name = filterName(filter, folders, collections)
  const modeLabel = ORGANIZE_OPTIONS.find(o => o.value === mode)?.label

  function openSheet(which) {
    setSheetTop(rowRef.current ? Math.round(rowRef.current.getBoundingClientRect().bottom) : null)
    setSheet(which)
  }

  let empty = null
  if (!albums.length) empty = emptyMessage
  else if (!shown.length) {
    empty = search
      ? `No albums match “${search}”.`
      : filter?.kind === 'folder' ? 'No albums in this folder yet.' : 'No albums with this tag yet.'
  }

  const list = empty ? (
    <p className="px-1 py-6 text-sm text-text-dim">{empty}</p>
  ) : (
    <LibraryAlbumList
      groups={groups}
      mode={mode}
      viewMode={viewMode}
      isMobile={isMobile}
      albumCollectionMap={albumCollectionMap}
      listenCounts={listenCounts}
      playingId={playingId}
      playbackPaused={playbackPaused}
      onOpenAlbum={onOpenAlbum}
      onArtistClick={onArtistClick}
      onLabelClick={onLabelClick}
      onEditTags={onEditTags}
      resetKey={`${mode}:${filter?.kind}:${filter?.id}:${search}`}
      scrollKey={`library-albums:${filter?.kind ?? 'all'}:${filter?.id ?? ''}`}
    />
  )

  if (isMobile) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <div ref={rowRef} className="flex items-center gap-2 h-11 px-3 border-b border-border flex-shrink-0">
          <button
            type="button"
            className="flex items-center gap-2 min-w-0 h-9 px-1 bg-transparent border-none rounded-none text-text text-[15px] font-semibold hover:bg-transparent"
            onClick={() => openSheet('tags')}
          >
            <span className={filter ? 'text-accent flex' : 'text-text-dim flex'}><TagIcon size={17} /></span>
            <span className="truncate">{name}</span>
            <span className="text-text-dim flex"><ChevronIcon size={12} direction="down" /></span>
          </button>
          <div className="flex-1" />
          <button
            type="button"
            className={`${smallCaps} flex items-center gap-1.5 h-9 px-1 bg-transparent border-none rounded-none text-text-dim whitespace-nowrap hover:bg-transparent`}
            onClick={() => openSheet('organize')}
          >
            Organize by <span className="text-text underline decoration-accent decoration-2 underline-offset-[5px]">{modeLabel}</span>
            <ChevronIcon size={10} direction="down" />
          </button>
          <ViewToggle value={viewMode} onChange={setViewMode} size={17} />
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-3">
          {list}
        </div>
        {sheet === 'tags' && (
          <BottomSheet title="Tags" top={sheetTop} onClose={() => setSheet(null)}>
            <TagTree
              tree={tree}
              selected={filter}
              variant="sheet"
              onSelect={f => { setFilter(f); setSheet(null) }}
            />
          </BottomSheet>
        )}
        {sheet === 'organize' && (
          <BottomSheet title="Organize by" top={sheetTop} onClose={() => setSheet(null)}>
            <div role="radiogroup" aria-label="Organize by" className="py-2">
              {ORGANIZE_OPTIONS.map(o => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === o.value}
                  className="w-full flex items-center gap-3 px-6 py-2.5 bg-transparent border-none rounded-none text-left hover:bg-transparent active:bg-hover"
                  onClick={() => { setMode(o.value); setSheet(null) }}
                >
                  <span className="flex-1 min-w-0">
                    <span className={`block text-[15px] font-semibold ${mode === o.value ? 'text-accent' : 'text-text'}`}>{o.label}</span>
                    <span className="block text-[13px] text-text-dim">{o.description}</span>
                  </span>
                  {mode === o.value && <span className="text-accent flex"><CheckIcon size={16} /></span>}
                </button>
              ))}
            </div>
          </BottomSheet>
        )}
      </div>
    )
  }

  return (
    <div className="flex-1 flex min-h-0">
      <aside className="w-[232px] flex-shrink-0 border-r border-border overflow-y-auto px-3 py-4">
        <div className="flex items-center justify-between px-1.5 mb-2">
          <span className={`${smallCaps} text-text-dim`}>Tags</span>
          {onCreateTag && (
            <button
              type="button"
              aria-label="New tag"
              title="New tag"
              className="w-6 h-6 p-0 flex items-center justify-center bg-transparent border-none text-text-dim hover:text-text hover:bg-transparent"
              onClick={() => setCreating(true)}
            >
              <PlusIcon size={13} />
            </button>
          )}
        </div>
        {creating && <NewTagInput onCreate={n => onCreateTag(n)} onDone={() => setCreating(false)} />}
        <TagTree tree={tree} selected={filter} onSelect={setFilter} variant="sidebar" />
      </aside>
      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-6 pb-6">
        <div className="sticky top-0 z-[3] bg-bg flex items-center gap-4 h-12">
          <div data-testid="library-title" className="min-w-0 truncate text-[13px]">
            <span className="font-semibold text-text">{name}</span>
            <span className="text-text-dim"> · {shown.length}</span>
          </div>
          <div className="flex-1" />
          <OrganizeTabs value={mode} onChange={setMode} />
          <div className="w-px h-4 bg-border" />
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
        {list}
      </div>
    </div>
  )
}
