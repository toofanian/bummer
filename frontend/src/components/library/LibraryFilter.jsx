import { useEffect, useRef, useState } from 'react'
import { useStoredState } from '../../hooks/useStoredState'
import { ROTATION_LEVELS, UNASSIGNED, rotationLabel } from '../../lib/rotation'
import { sameFilter } from '../../lib/libraryFilter'
import { AllAlbumsIcon, ChevronIcon, MoreIcon, PlusIcon } from '../icons'
import TagTree from './TagTree'

// Small control and section labels: body type, sentence case (#314).
const smallCaps = 'text-[13px] font-semibold'
const isBool = v => v === 'true' || v === 'false'

function DecadeName({ decade }) {
  return <>{decade}<span className="decade-s">s</span></>
}

// A small popover menu of plain actions, closed by a click outside or Escape.
function Menu({ label, items, onClose, align = 'right' }) {
  const ref = useRef(null)
  const [confirming, setConfirming] = useState(null)
  useEffect(() => {
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={`absolute top-full mt-1 z-[20] min-w-[170px] py-1 bg-surface border border-border rounded shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}
      onClick={e => e.stopPropagation()}
    >
      {items.map(item => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className={`w-full block text-left px-3 py-2 text-[13px] bg-transparent border-none rounded-none hover:bg-hover ${item.danger ? 'text-red-400' : 'text-text'}`}
          onClick={() => {
            if (item.confirm && confirming !== item.label) { setConfirming(item.label); return }
            onClose()
            item.onSelect()
          }}
        >
          {confirming === item.label ? item.confirm : item.label}
        </button>
      ))}
    </div>
  )
}

function NameInput({ placeholder, onSubmit, onDone }) {
  const [name, setName] = useState('')
  return (
    <input
      autoFocus
      className="w-full !text-[13px] !py-1 my-1"
      placeholder={placeholder}
      aria-label={placeholder}
      value={name}
      onChange={e => setName(e.target.value)}
      onBlur={onDone}
      onKeyDown={e => {
        if (e.key === 'Enter' && name.trim()) { onSubmit(name.trim()); onDone() }
        else if (e.key === 'Escape') { e.stopPropagation(); onDone() }
      }}
    />
  )
}

/**
 * The Library filter (#263): All albums, then collapsible sections for the
 * user's Tags (folders and tags) and the built-in Genres and Decades, set
 * apart from them. One filter at a time; All albums clears it.
 * variant 'sidebar' (desktop) or 'sheet' (phone, inside the Filter sheet).
 */
export default function LibraryFilter({
  tree,
  builtIn,
  selected,
  onSelect,
  variant = 'sidebar',
  onCreateTag,
  onCreateFolder,
  onManageFolders,
  onRenameTag,
  onDeleteTag,
  onTreeDrop,
  tagsError = false,
  onRetryTags,
  rotationCounts = null,
}) {
  const sheet = variant === 'sheet'
  const [tagsOpen, setTagsOpen] = useStoredState('library_filter_tags', isBool, 'true')
  const [genresOpen, setGenresOpen] = useStoredState('library_filter_genres', isBool, 'true')
  const [decadesOpen, setDecadesOpen] = useStoredState('library_filter_decades', isBool, 'true')
  const [rotationOpen, setRotationOpen] = useStoredState('library_filter_rotation', isBool, 'true')
  const [addMenu, setAddMenu] = useState(false)
  const [naming, setNaming] = useState(null) // 'tag' | 'folder' | null
  const [tagMenu, setTagMenu] = useState(null) // tag id
  const [editing, setEditing] = useState(false)

  const allSelected = !selected
  const rowBase = sheet
    ? 'min-h-11 gap-3 px-4 mx-2 rounded-lg text-[15px]'
    : 'h-[29px] gap-2 px-1.5 rounded text-[13px]'

  function section({ id, title, open, setOpen, extra, children }) {
    const isOpen = open === 'true'
    return (
      <section aria-label={title} className={sheet ? 'pt-3' : 'pt-3 pb-2 border-t border-border mt-2'}>
        <div className={`relative flex items-center ${sheet ? 'px-4 h-8' : 'h-7 px-0.5'}`}>
          <button
            type="button"
            aria-expanded={isOpen}
            data-testid={`filter-section-${id}`}
            className={`${smallCaps} flex-1 flex items-center gap-2 h-full p-0 bg-transparent border-none rounded-none text-left text-text-dim hover:text-text hover:bg-transparent`}
            onClick={() => setOpen(isOpen ? 'false' : 'true')}
          >
            <ChevronIcon size={9} direction={isOpen ? 'down' : 'right'} />
            {title}
          </button>
          {extra}
        </div>
        {isOpen && <div className={sheet ? 'pt-1' : 'pt-1'}>{children}</div>}
      </section>
    )
  }

  // Genres and Decades (#284): wrapping chips with album counts.
  const chipRow = `flex flex-wrap ${sheet ? 'gap-2 px-4 pt-1' : 'gap-1.5 px-0.5 pt-0.5'}`
  function chip(filter, label, count) {
    const isSelected = sameFilter(selected, filter)
    return (
      <button
        key={`${filter.kind}-${filter.id}`}
        type="button"
        data-chip
        aria-pressed={isSelected}
        className={`inline-flex items-baseline gap-1.5 rounded-full border whitespace-nowrap ${
          sheet ? 'min-h-9 px-3.5 py-1.5 text-[14px]' : 'px-2.5 py-[3px] text-[12px]'
        } ${isSelected
          ? 'bg-accent border-accent text-on-accent font-semibold hover:bg-accent'
          : 'bg-transparent border-border text-text hover:bg-hover'}`}
        onClick={() => onSelect(isSelected && !sheet ? null : filter)}
      >
        <span>{label}</span>
        <span aria-hidden="true" className={`tabular-nums text-[0.85em] ${isSelected ? 'opacity-80' : 'text-text-dim'}`}>{count}</span>
      </button>
    )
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
            items={[
              { label: 'Delete tag', confirm: `Delete “${node.name}”?`, danger: true, onSelect: () => onDeleteTag(node.id) },
            ]}
          />
        )}
      </span>
    )
  }

  const addItems = [
    onCreateTag && { label: 'New tag', onSelect: () => { setTagsOpen('true'); setNaming('tag') } },
    onCreateFolder && { label: 'New folder', onSelect: () => { setTagsOpen('true'); setNaming('folder') } },
    onManageFolders && { label: 'Manage folders', onSelect: onManageFolders },
  ].filter(Boolean)

  const addButton = addItems.length > 0 && (
    <span className="relative">
      <button
        type="button"
        aria-label="Add tag or folder"
        aria-haspopup="menu"
        title="New tag or folder"
        className={`flex items-center justify-center p-0 bg-transparent border-none text-text-dim hover:text-text hover:bg-transparent ${sheet ? 'w-9 h-9' : 'w-6 h-6'}`}
        onClick={() => setAddMenu(v => !v)}
      >
        <PlusIcon size={sheet ? 16 : 13} />
      </button>
      {addMenu && <Menu label="Add" items={addItems} onClose={() => setAddMenu(false)} />}
    </span>
  )

  const hasTags = tree.folders.length > 0 || tree.tags.length > 0
  const canEdit = !!onTreeDrop && hasTags
  const isEditing = editing && canEdit

  const editButton = canEdit && (
    <button
      type="button"
      aria-label={isEditing ? 'Done editing tags' : 'Edit tags'}
      // One fixed box for both words, centered over the rows' handle column,
      // so Edit and Done sit in the same spot and line up with the list.
      className={`flex-shrink-0 flex items-center justify-center -mr-0.5 bg-transparent border-none p-0 font-semibold hover:bg-transparent ${isEditing ? 'text-accent' : 'text-text-dim hover:text-text'} ${sheet ? 'w-12 h-9 text-[15px]' : 'w-9 h-6 text-[12px]'}`}
      onClick={() => {
        if (!isEditing) { setTagsOpen('true'); setNaming(null); setTagMenu(null) }
        setEditing(!isEditing)
      }}
    >
      {isEditing ? 'Done' : 'Edit'}
    </button>
  )

  return (
    <div data-testid={`library-filter-${variant}`} className={sheet ? 'pb-4' : 'flex flex-col'}>
      <button
        type="button"
        aria-pressed={allSelected}
        className={`relative flex items-center bg-transparent border-none text-left text-text hover:bg-hover ${rowBase} ${allSelected ? '!bg-selected font-semibold' : ''} ${sheet ? 'mt-2 w-[calc(100%-1rem)]' : 'w-full'}`}
        onClick={() => onSelect(null)}
      >
        {allSelected && !sheet && <span aria-hidden="true" className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-accent" />}
        <span className={`flex ${allSelected ? 'text-accent' : 'text-text-dim'}`}><AllAlbumsIcon size={sheet ? 17 : 14} /></span>
        All albums
      </button>

      {section({
        id: 'tags',
        title: 'Tags',
        open: tagsOpen,
        setOpen: setTagsOpen,
        extra: (
          <span className="flex items-center gap-1">
            {/* Hidden, not removed, while editing, so Done takes Edit's place. */}
            {addButton && <span style={isEditing ? { visibility: 'hidden' } : undefined}>{addButton}</span>}
            {editButton}
          </span>
        ),
        children: (
          <>
            {naming && (
              <div className={sheet ? 'px-4' : 'px-1'}>
                <NameInput
                  placeholder={naming === 'tag' ? 'New tag name' : 'New folder name'}
                  onSubmit={name => {
                    // Made inside the folder that is picked, if one is.
                    const folderId = selected?.kind === 'folder' ? selected.id : null
                    return naming === 'tag' ? onCreateTag(name, folderId) : onCreateFolder(name, folderId)
                  }}
                  onDone={() => setNaming(null)}
                />
              </div>
            )}
            {tagsError && !hasTags ? (
              <div className={`flex items-center gap-2 text-text-dim ${sheet ? 'px-6 py-2 text-[14px]' : 'px-2 py-1 text-[12px]'}`}>
                <span>Couldn’t load your tags.</span>
                {onRetryTags && (
                  <button type="button" className="p-0 bg-transparent border-none text-accent underline hover:bg-transparent" onClick={onRetryTags}>Retry</button>
                )}
              </div>
            ) : hasTags
              ? <TagTree tree={tree} selected={selected} onSelect={onSelect} variant={variant} renderExtra={tagExtra} editing={isEditing} onDrop={onTreeDrop} onRename={onRenameTag} />
              : !naming && <p className={`text-text-dim ${sheet ? 'px-6 py-2 text-[14px]' : 'px-2 py-1 text-[12px]'}`}>No tags yet.</p>}
          </>
        ),
      })}

      {rotationCounts && section({
        id: 'rotation',
        title: 'Rotation',
        open: rotationOpen,
        setOpen: setRotationOpen,
        children: (
          <div role="group" aria-label="Rotation" className={chipRow}>
            {[...ROTATION_LEVELS.map(l => l.value), UNASSIGNED].map(id => chip({ kind: 'rotation', id }, rotationLabel(id), rotationCounts[id] ?? 0))}
          </div>
        ),
      })}

      {builtIn.genres.length > 0 && section({
        id: 'genres',
        title: 'Genres',
        open: genresOpen,
        setOpen: setGenresOpen,
        children: (
          <div role="group" aria-label="Genres" className={chipRow}>
            {builtIn.genres.map(g => chip({ kind: 'genre', id: g.id }, g.name, g.count))}
          </div>
        ),
      })}

      {builtIn.decades.length > 0 && section({
        id: 'decades',
        title: 'Decades',
        open: decadesOpen,
        setOpen: setDecadesOpen,
        children: (
          <div role="group" aria-label="Decades" className={chipRow}>
            {builtIn.decades.map(d => chip({ kind: 'decade', id: d.id }, <DecadeName decade={d.decade} />, d.count))}
          </div>
        ),
      })}
    </div>
  )
}
