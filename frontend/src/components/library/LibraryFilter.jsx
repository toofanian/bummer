import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ROTATION_LEVELS, UNASSIGNED, rotationLabel } from '../../lib/rotation'
import { FILTER_TABS, picksIn, pickOf, togglePick } from '../../lib/libraryFilter'
import { NO_FOLDER, hasTagNamed, noFolderDrop, tagMatches, tagsInFolder, withNoFolder } from '../../lib/tagTree'
import { plural } from '../../lib/libraryGroups'
import { useScrollPager } from '../../hooks/useScrollPager'
import { FolderIcon, MoreIcon, PlusIcon, TagIcon } from '../icons'
import TabBar from '../TabBar'
import { TabStack, TabPane } from '../TabPanes'
import BottomSheet, { SheetTitleActions } from './BottomSheet'
import { useSheetTitleSlot } from './sheetTitleSlot'
import TagTree from './TagTree'
import { Menu, NameInput } from './TagMenus'
import TagSearch, { TagPath } from './TagSearch'
import { RotationSymbol } from './RotationMenu'


const ROTATION_IDS = [...ROTATION_LEVELS.map(l => l.value), UNASSIGNED]
const NO_COUNTS = { tags: new Map(), genre: new Map(), decade: new Map(), rotation: new Map() }

function DecadeName({ decade }) {
  return <>{decade}<span className="decade-s">s</span></>
}

function CloseGlyph({ size = 10 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
      <path d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

// A note for a genre, a calendar page for a decade.
function GenreGlyph({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 12.2V3.4l7-1.6v8.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <ellipse cx="4.4" cy="12.3" rx="2" ry="1.6" fill="currentColor" />
      <ellipse cx="11.4" cy="10.6" rx="2" ry="1.6" fill="currentColor" />
    </svg>
  )
}
function DecadeGlyph({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function PickIcon({ pick, size }) {
  const icon = {
    tag: () => <TagIcon size={size} />,
    folder: () => <FolderIcon size={size} />,
    genre: () => <GenreGlyph size={size} />,
    decade: () => <DecadeGlyph size={size} />,
    rotation: () => (pick.id === UNASSIGNED
      ? <span className="block rounded-full border border-dashed border-current" style={{ width: size - 3, height: size - 3 }} />
      : <RotationSymbol level={pick.id} size={size} />),
  }[pick.kind]
  return <span data-pick-icon={pick.kind} className="flex items-center justify-center">{icon?.()}</span>
}

const pickKey = p => `${p.kind}-${p.id}`
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Slides chips to their new places (FLIP) and grows new ones in, so a new
// pick is seen arriving at the start and the gap closes when one goes.
function useChipMotion(keys) {
  const listRef = useRef(null)
  const rects = useRef(new Map())
  const known = useRef(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const before = known.current
    const added = before ? keys.filter(k => !before.has(k)) : []
    const still = !reducedMotion()
    if (added.length) list.scrollTo?.({ left: 0, behavior: still ? 'smooth' : 'auto' })
    const next = new Map()
    for (const el of list.children) {
      const key = el.dataset.key
      const rect = el.getBoundingClientRect()
      next.set(key, rect)
      if (!still || !before || !el.animate) continue
      const old = rects.current.get(key)
      if (!before.has(key)) {
        el.animate(
          [{ opacity: 0, transform: 'translateX(-16px) scale(0.6)' }, { opacity: 1, transform: 'none' }],
          { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' },
        )
      } else if (old && (old.left !== rect.left || old.top !== rect.top)) {
        el.animate(
          [{ transform: `translate(${old.left - rect.left}px, ${old.top - rect.top}px)` }, { transform: 'none' }],
          { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        )
      }
    }
    rects.current = next
    known.current = new Set(keys)
  }, [keys.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  return listRef
}

/**
 * The picks in force (#439), as chips that drop their pick on a tap, so what
 * filters the Library is always in view. The newest comes first, sliding in
 * at the start. size 'sheet' (the phone sheet's foot, one
 * row that scrolls sideways) or 'bar' (above the desktop list, wraps).
 */
export function ActivePicks({ picks, labelOf, onRemove, size = 'sheet' }) {
  const sheet = size === 'sheet'
  const ordered = [...picks].reverse()
  const listRef = useChipMotion(ordered.map(pickKey))
  return (
    <ul ref={listRef} aria-label="Active filters" className={`m-0 p-0 list-none flex items-center gap-2 min-w-0 ${sheet ? 'overflow-x-auto no-scrollbar' : 'flex-wrap'}`}>
      {ordered.map(p => {
        const label = labelOf(p)
        const key = pickKey(p)
        return (
          <li key={key} data-key={key} className="flex-shrink-0">
            <button
              type="button"
              aria-label={`Remove ${label}`}
              className={`flex items-center gap-1.5 rounded-full border border-accent/50 bg-accent/15 text-accent font-semibold whitespace-nowrap hover:bg-accent/25 ${
                sheet ? 'h-8 pl-3 pr-2.5 text-[14px]' : 'h-7 pl-2.5 pr-2 text-[12px]'
              }`}
              onClick={() => onRemove(p)}
            >
              <PickIcon pick={p} size={sheet ? 14 : 12} />
              {label}
              <span className="flex opacity-70"><CloseGlyph size={sheet ? 10 : 9} /></span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// + New and Edit for the tag tree. Phone: they sit at the two ends of the
// sheet's title row (#439), and New's choices slide up in a sheet of their
// own (#354); desktop: a row over the tree, New opens a dropdown.
function TagControls({ sheet, inTitle = false, canEdit, editing, onToggleEdit, addItems }) {
  const [menu, setMenu] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  // Small pill buttons, edges lined up with the rows' icons and counts. On
  // the phone they stay slim (#495); .tap-target keeps a 44px hit area.
  const control = `flex items-center gap-1 rounded-full border bg-transparent font-semibold leading-none hover:bg-hover active:bg-hover ${sheet ? 'tap-target h-[26px] px-2.5 text-[13px]' : 'h-7 px-2.5 text-[12px]'}`
  return (
    <div className={`flex items-center justify-between ${inTitle ? 'flex-1 !pointer-events-none [&>*]:pointer-events-auto' : `flex-shrink-0 ${sheet ? 'px-3 pt-3 pb-3' : 'px-1.5 pb-2'}`}`}>
      {/* Hidden, not removed, while editing, so the row doesn't shift. */}
      <span className="relative" style={editing ? { visibility: 'hidden' } : undefined}>
        {addItems.length > 0 && (
          <button
            type="button"
            aria-label="Add tag or folder"
            aria-haspopup="menu"
            title="New tag or folder"
            className={`${control} border-border text-text`}
            onClick={() => { if (sheet) setNewOpen(true); setMenu(v => !v) }}
          >
            <span className="flex text-accent"><PlusIcon size={sheet ? 12 : 11} /></span>
            New
          </button>
        )}
        {menu && !sheet && <Menu label="Add" align="left" items={addItems} onClose={() => setMenu(false)} />}
        {menu && sheet && (
          <BottomSheet title="New" open={newOpen} onClose={() => { setNewOpen(false); setMenu(false) }}>
            <div role="menu" aria-label="Add" className="py-2">
              {addItems.map(item => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="w-full block text-left px-6 py-3 text-[15px] text-text bg-transparent border-none rounded-none active:bg-hover hover:bg-transparent"
                  onClick={() => { setNewOpen(false); item.onSelect() }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </BottomSheet>
        )}
      </span>
      {canEdit && (
        <button
          type="button"
          aria-label={editing ? 'Done editing tags' : 'Edit tags'}
          className={`${control} ${editing ? 'border-accent text-accent' : 'border-border text-text'}`}
          onClick={onToggleEdit}
        >
          {editing ? 'Done' : 'Edit'}
        </button>
      )}
    </div>
  )
}

/**
 * The Library filter (#263, #439): tabs for the user's Tags and the built-in
 * Rotation, Genres and Decades. Picks combine across tabs, one per tab (a tag
 * plus the 90s); a tap on a pick drops it. Counts say how many albums a pick
 * would show alongside the picks in the other tabs.
 *
 * The Tags tab is where tags are made and kept in order: + New, and Edit for
 * dragging, renaming and moving (a tap only filters outside Edit).
 *
 * variant 'sheet' (phone, the Filter sheet): the app's tab bar, swiping
 * between tabs, big rows, and a foot with the active picks and a button with
 * the live album count (onDone closes the sheet). variant 'sidebar' (desktop).
 *
 * selected: the list of picks; onSelect(picks) gets the new list. scope: the
 * folders and tag memberships, so a folder and a tag inside it are not both
 * picked.
 */
export default function LibraryFilter({
  tree: realTree,
  builtIn,
  selected,
  scope,
  onSelect,
  counts = NO_COUNTS,
  tab = 'tags',
  onTabChange,
  variant = 'sidebar',
  onCreateTag,
  onCreateFolder,
  onManageFolders,
  onRenameTag,
  onDeleteTag,
  onTreeDrop,
  tagsError = false,
  onRetryTags,
  showRotation = true,
  labelOf = p => String(p.id),
  total = 0,
  onDone,
}) {
  const sheet = variant === 'sheet'
  const titleSlot = useSheetTitleSlot()
  const picks = selected ?? []
  const [naming, setNaming] = useState(null) // 'folder' | null
  // One field finds tags and makes them (#462).
  const [query, setQuery] = useState('')
  const [focusAsk, setFocusAsk] = useState(0)
  const [tagMenu, setTagMenu] = useState(null) // tag id
  const [editing, setEditing] = useState(false)

  // Each tab that filters shows how many picks it holds (#439).
  const GROUP_OF = { tags: 'tags', genres: 'genre', decades: 'decade', rotation: 'rotation' }
  const tabs = (showRotation ? FILTER_TABS : FILTER_TABS.filter(t => t.id !== 'rotation'))
    .map(t => ({ ...t, count: picksIn(picks, GROUP_OF[t.id]).length }))
  const tabIds = tabs.map(t => t.id)
  const activeTab = tabIds.includes(tab) ? tab : 'tags'
  const searching = !!query.trim()
  const tree = useMemo(() => withNoFolder(realTree), [realTree])
  // Searching lists matches flat, one line each with a folder breadcrumb (#462).
  const matches = useMemo(() => tagMatches(realTree, query), [realTree, query])
  const hasTags = realTree.folders.length > 0 || realTree.tags.length > 0
  const canEdit = !!onTreeDrop && hasTags
  const isEditing = editing && canEdit && activeTab === 'tags'
  const onDrop = useMemo(() => onTreeDrop && ((drag, target) => {
    const real = noFolderDrop(drag, target)
    if (real) onTreeDrop(...real)
  }), [onTreeDrop])

  function changeTab(id) {
    if (id !== 'tags') setEditing(false)
    onTabChange?.(id)
  }
  // Phone: swipe the sheet left/right between tabs, not while dragging tags.
  const swipeRef = useScrollPager({ tabs: tabIds, activeTab, onChange: changeTab, enabled: sheet && !isEditing })

  const pick = filter => onSelect(togglePick(picks, filter, scope))
  const tagPicks = picksIn(picks, 'tags')
  // New tags and folders are made inside the folder that is picked, if one is.
  const pickedFolderId = () => tagPicks.filter(p => p.kind === 'folder').at(-1)?.id ?? null

  // Tags -----------------------------------------------------------------------
  const rowDetail = node => {
    if (node.kind === 'folder') return sheet && !node.fixed ? { count: tagsInFolder(node) } : {}
    const n = counts.tags.get(node.id) ?? 0
    if (!sheet) return { count: n }
    return {
      lead: <span data-testid="tag-symbol" className="flex-shrink-0 flex text-accent"><TagIcon size={18} /></span>,
      sub: plural(n, 'album'),
    }
  }

  const tagExtra = node => {
    if (node.kind !== 'tag' || !onDeleteTag) return null
    const open = tagMenu === node.id
    return (
      <span className="relative flex-shrink-0">
        <button
          type="button"
          aria-label={`More for ${node.name}`}
          aria-haspopup="menu"
          className={`flex items-center justify-center p-0 bg-transparent border-none rounded-none text-text-dim hover:text-text hover:bg-transparent ${
            sheet ? 'w-9 h-9' : `w-5 h-5 ${open ? '' : 'opacity-0 group-hover/row:opacity-100 focus:opacity-100'}`
          }`}
          onClick={e => { e.stopPropagation(); setTagMenu(open ? null : node.id) }}
        >
          <MoreIcon size={sheet ? 18 : 14} />
        </button>
        {open && (
          <Menu
            label={`${node.name} actions`}
            onClose={() => setTagMenu(null)}
            items={[{ label: 'Delete tag', confirm: `Delete “${node.name}”?`, danger: true, onSelect: () => onDeleteTag(node.id) }]}
          />
        )}
      </span>
    )
  }

  function focusSearch() {
    setNaming(null)
    setFocusAsk(n => n + 1)
  }

  const addItems = [
    // New tag goes to the find-or-make field (#462).
    onCreateTag && { label: 'New tag', onSelect: focusSearch },
    onCreateFolder && { label: 'New folder', onSelect: () => setNaming('folder') },
    onManageFolders && { label: 'Manage folders', onSelect: onManageFolders },
  ].filter(Boolean)

  const dim = sheet ? 'px-6 py-3 text-[14px]' : 'px-2 py-1 text-[12px]'
  const inTitle = sheet && titleSlot
  const controls = (
    <TagControls
      sheet={sheet}
      inTitle={inTitle}
      canEdit={canEdit}
      editing={isEditing}
      addItems={addItems}
      onToggleEdit={() => {
        if (!isEditing) { setNaming(null); setTagMenu(null); setQuery('') }
        setEditing(!isEditing)
      }}
    />
  )
  const tagsPane = (
    <>
      {!inTitle && controls}
      {!isEditing && (onCreateTag || hasTags) && (
        <TagSearch
          className={`flex-shrink-0 ${sheet ? 'px-4 pt-3' : 'px-1 pb-1.5'}`}
          focusAsk={focusAsk}
          value={query}
          onChange={setQuery}
          exists={!onCreateTag || hasTagNamed(realTree, query)}
          onCreate={name => onCreateTag(name, pickedFolderId())}
          big={sheet}
        />
      )}
      <div className={sheet ? 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain pt-2 pb-4' : ''}>
        {naming && (
          <div className={sheet ? 'px-4' : 'px-1'}>
            <NameInput
              placeholder="New folder name"
              what="folder"
              big={sheet}
              onSubmit={name => onCreateFolder(name, pickedFolderId())}
              onDone={() => setNaming(null)}
            />
          </div>
        )}
        {tagsError && !hasTags ? (
          <div className={`flex items-center gap-2 text-text-dim ${dim}`}>
            <span>Couldn’t load your tags.</span>
            {onRetryTags && (
              <button type="button" className="p-0 bg-transparent border-none text-accent underline hover:bg-transparent" onClick={onRetryTags}>Retry</button>
            )}
          </div>
        ) : searching ? (
          matches.length ? (
            <ul aria-label="Matching tags" className={`m-0 p-0 list-none ${sheet ? '' : 'flex flex-col gap-px'}`}>
              {matches.map(m => {
                const on = pickOf(picks, { kind: 'tag', id: m.id })
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      className={`w-full flex items-center gap-2.5 text-left bg-transparent border-none rounded-none hover:bg-hover active:bg-hover ${
                        sheet ? 'min-h-12 px-4 text-[15px]' : 'min-h-7 px-1.5 text-[13px] rounded'
                      } ${on ? 'text-accent font-semibold' : 'text-text'}`}
                      onClick={() => pick({ kind: 'tag', id: m.id })}
                    >
                      <span className="flex-shrink-0 flex text-accent"><TagIcon size={sheet ? 18 : 12} /></span>
                      <span className={`min-w-0 truncate ${m.path.length ? 'flex-shrink-0 max-w-[60%]' : 'flex-1'}`}>{m.name}</span>
                      {m.path.length > 0 && <TagPath path={m.path} className={`flex-1 font-normal ${sheet ? 'text-[12px]' : 'text-[11px]'}`} />}
                      <span className={`flex-shrink-0 tabular-nums text-text-dim font-normal ${sheet ? 'text-[13px]' : 'text-[11px]'}`}>{counts.tags.get(m.id) ?? 0}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <p className={`m-0 text-text-dim ${dim}`}>No tags match.</p>
        ) : hasTags ? (
          <TagTree
            tree={tree}
            selected={tagPicks}
            onSelect={f => f && pick(f)}
            variant={sheet ? 'page' : 'sidebar'}
            folderPicks
            initiallyOpen={[NO_FOLDER]}
            rowDetail={rowDetail}
            renderExtra={tagExtra}
            editing={isEditing}
            onDrop={onDrop}
            onRename={onRenameTag}
          />
        ) : !naming && <p className={`m-0 text-text-dim ${dim}`}>No tags yet.</p>}
      </div>
    </>
  )

  // Genres, Decades, Rotation --------------------------------------------------
  const scroll = sheet ? 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain' : ''
  const faded = n => (n ? '' : 'opacity-40')
  // Decade and rotation cards share one look.
  const card = `border text-left transition-colors duration-150 ${sheet ? 'h-[76px] rounded-xl px-3.5 py-3' : 'h-[52px] rounded-lg px-2.5 py-2'}`
  const cardOn = 'bg-accent border-accent text-on-accent hover:bg-accent'
  const cardOff = n => `bg-surface-2/40 border-border text-text hover:bg-hover ${faded(n)}`
  const cardName = `font-display font-extrabold leading-none tracking-tight ${sheet ? 'text-[22px]' : 'text-[16px]'}`
  const cardCount = `tabular-nums leading-none ${sheet ? 'text-[12px]' : 'text-[11px]'}`

  const genresPane = (
    <div className={scroll}>
      {builtIn.genres.length ? (
        <div role="group" aria-label="Genres" className={`flex flex-wrap ${sheet ? 'gap-2 px-4 pt-3 pb-4' : 'gap-1.5 px-0.5 pt-1'}`}>
          {builtIn.genres.map(g => {
            const on = pickOf(picks, { kind: 'genre', id: g.id })
            const n = counts.genre.get(g.id) ?? g.count
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                className={`inline-flex items-baseline gap-1.5 rounded-full border whitespace-nowrap transition-colors duration-150 ${
                  sheet ? 'min-h-10 px-4 py-2 text-[15px]' : 'px-2.5 py-[3px] text-[12px]'
                } ${on ? 'bg-accent border-accent text-on-accent font-semibold hover:bg-accent' : `bg-surface-2/40 border-border text-text hover:bg-hover ${faded(n)}`}`}
                onClick={() => pick({ kind: 'genre', id: g.id })}
              >
                <span>{g.name}</span>
                <span aria-hidden="true" className={`tabular-nums text-[0.8em] ${on ? 'opacity-75' : 'text-text-dim'}`}>{n}</span>
              </button>
            )
          })}
        </div>
      ) : <p className={`m-0 text-text-dim ${dim}`}>No genres yet.</p>}
    </div>
  )

  const decadesPane = (
    <div className={scroll}>
      <div role="group" aria-label="Decades" className={`grid ${sheet ? 'grid-cols-3 gap-2.5 px-4 pt-3 pb-4' : 'grid-cols-2 gap-1.5 px-0.5 pt-1'}`}>
        {builtIn.decades.map(d => {
          const on = pickOf(picks, { kind: 'decade', id: d.id })
          const n = counts.decade.get(d.id) ?? 0
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={on}
              data-filter-card=""
              className={`${card} flex flex-col items-start justify-between ${on ? cardOn : cardOff(n)}`}
              onClick={() => pick({ kind: 'decade', id: d.id })}
            >
              <span data-filter-card-name="" className={cardName}><DecadeName decade={d.decade} /></span>
              <span aria-hidden="true" className={`${cardCount} ${on ? 'opacity-75' : 'text-text-dim'}`}>{n}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  // One full-width card per level, in the decade cards' style (#560).
  const rotationPane = (
    <div className={scroll}>
      <div role="group" aria-label="Rotation" className={`grid grid-cols-1 ${sheet ? 'gap-2.5 px-4 pt-3 pb-4' : 'gap-1.5 px-0.5 pt-1'}`}>
        {ROTATION_IDS.map(id => {
          const on = pickOf(picks, { kind: 'rotation', id })
          const n = counts.rotation.get(id) ?? 0
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              data-filter-card=""
              className={`${card} flex items-center justify-between gap-3 ${on ? cardOn : cardOff(n)}`}
              onClick={() => pick({ kind: 'rotation', id })}
            >
              <span className="flex flex-col items-start justify-between h-full min-w-0">
                <span data-filter-card-name="" className={cardName}>{rotationLabel(id)}</span>
                <span aria-hidden="true" className={`${cardCount} ${on ? 'opacity-75' : 'text-text-dim'}`}>{n}</span>
              </span>
              <span aria-hidden="true" className={`flex-shrink-0 flex items-center justify-center ${on ? '' : 'text-text-dim'}`}>
                {id === UNASSIGNED
                  ? <span className={`block rounded-full border-2 border-dashed border-current ${sheet ? 'w-6 h-6' : 'w-4 h-4'}`} />
                  : <RotationSymbol level={id} size={sheet ? 28 : 18} />}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )

  const panes = { tags: tagsPane, genres: genresPane, decades: decadesPane, rotation: rotationPane }

  if (!sheet) {
    return (
      <div data-testid="library-filter-sidebar" className="flex-1 min-h-0 flex flex-col">
        <div role="tablist" aria-label="Filter by" className="flex-shrink-0 mx-3 flex items-stretch gap-3.5 h-12 px-1.5 border-b border-border">
          {tabs.map(t => {
            const on = t.id === activeTab
            const marked = t.count > 0
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={`relative flex items-center gap-1 bg-transparent border-none rounded-none p-0 text-[13px] font-semibold whitespace-nowrap hover:bg-transparent ${marked ? 'text-accent' : on ? 'text-text' : 'text-text-dim hover:text-text'}`}
                onClick={() => changeTab(t.id)}
              >
                <span className="tabular-nums">{marked ? `${t.label} (${t.count})` : t.label}</span>
                {on && <span aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" />}
              </button>
            )
          })}
        </div>
        <div data-testid="library-filter-scroll" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 pt-2 pb-4">
          {panes[activeTab]}
        </div>
      </div>
    )
  }

  return (
    <div data-testid="library-filter-sheet" className="h-full flex flex-col">
      {inTitle && activeTab === 'tags' && <SheetTitleActions>{controls}</SheetTitleActions>}
      <TabBar tabs={tabs} activeTab={activeTab} onTabChange={changeTab} ariaLabel="Filter by" />
      <TabStack ref={swipeRef} paged className={`flex-1 ${isEditing ? '!overflow-x-hidden' : ''}`}>
        {tabs.map(t => (
          <TabPane key={t.id} tabId={t.id} paged active={t.id === activeTab} className="flex flex-col overflow-hidden">
            {panes[t.id]}
          </TabPane>
        ))}
      </TabStack>
      <div className="flex-shrink-0 border-t border-border px-4 pt-3 pb-3 bg-surface">
        {picks.length > 0 && (
          <div className="mb-3 -mx-4 px-4">
            <ActivePicks picks={picks} labelOf={labelOf} onRemove={p => onSelect(togglePick(picks, p))} />
          </div>
        )}
        <div className="flex items-center gap-2.5">
          {picks.length > 0 && (
            <button
              type="button"
              aria-label="Clear filters"
              className="h-12 px-5 rounded-xl border border-border bg-transparent text-[15px] font-semibold text-text hover:bg-hover active:bg-hover"
              onClick={() => onSelect([])}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="flex-1 h-12 rounded-xl border-none bg-accent text-on-accent text-[16px] font-semibold tabular-nums hover:bg-accent active:opacity-90"
            onClick={onDone}
          >
            Show {plural(total, 'album')}
          </button>
        </div>
      </div>
    </div>
  )
}
