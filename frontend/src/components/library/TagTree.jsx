import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { FolderIcon, GripIcon, TagIcon } from '../icons'
import { sameFilter } from '../../lib/libraryFilter'
import { dropPosition } from '../../lib/tagTreeDrop'

// Folder ids on the way to the selected node, so it starts out visible.
function ancestorsOf(nodes, filter, trail = []) {
  for (const node of nodes) {
    if (node.kind === filter?.kind && node.id === filter?.id) return trail
    if (node.kind === 'folder') {
      const found = ancestorsOf(node.children, filter, [...trail, node.id])
      if (found) return found
    }
  }
  return null
}

// Pointer drags land where the pointer is; keyboard drags on the nearest row.
function collide(args) {
  const hits = pointerWithin(args)
  return hits.length ? hits : closestCenter(args)
}

// The name box for renaming a tag in Edit mode (#283). Enter or leaving the
// box saves a new, non-empty name; Escape keeps the old one.
function RenameInput({ name, sheet, onSave, onDone }) {
  const [value, setValue] = useState(name)
  const done = useRef(false)
  function finish(save) {
    if (done.current) return
    done.current = true
    const next = value.trim()
    if (save && next && next !== name) onSave(next)
    onDone()
  }
  return (
    <input
      autoFocus
      aria-label={`Rename ${name}`}
      className={`flex-1 min-w-0 !py-0.5 ${sheet ? '!text-[15px]' : '!text-[13px]'}`}
      value={value}
      onFocus={e => e.target.select()}
      onChange={e => setValue(e.target.value)}
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
      }}
    />
  )
}

function Row({ row, sheet, page, detail, editing, isSelected, isOpen, drop, dragging, onPick, onToggle, renderExtra, renaming, onRename, onRenameDone }) {
  const { key, label, icon, depth, folder, node, parentId } = row
  const data = { kind: node.kind, id: node.id, parentId, open: !!isOpen }
  // A fixed row (the Tags section's "No folder", #354) can't be dragged.
  const { attributes, listeners, setNodeRef: setDragNode, setActivatorNodeRef } = useDraggable({ id: key, data, disabled: !editing || !!node.fixed })
  const { setNodeRef: setDropNode } = useDroppable({ id: key, data, disabled: !editing })
  const setRef = el => { setDragNode(el); setDropNode(el) }

  // A folder's icon shows whether it is open, and opens or closes it.
  const folderToggle = folder && (
    <button
      type="button"
      aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
      aria-expanded={!!isOpen}
      className={`tap-target flex-shrink-0 flex items-center justify-center bg-transparent border-none p-0 rounded-none hover:bg-transparent ${page ? 'text-accent' : `hover:text-text ${isSelected && !editing ? 'text-accent' : 'text-text-dim'}`}`}
      onClick={e => { e.stopPropagation(); onToggle(folder.id) }}
    >
      <FolderIcon size={page ? 18 : sheet ? 17 : 14} open={!!isOpen} />
    </button>
  )
  const indent = page ? 12 + depth * 20 : sheet ? 16 + depth * 18 : 6 + depth * 14
  // The Tags section's rows (#354): a tag symbol and album count under
  // the name for a tag, the number of tags inside for a folder.
  // The sidebar takes only a count from rowDetail (#439).
  const full = detail?.(node) ?? {}
  const info = page ? full : { count: full.count }
  const lead = info.lead ?? folderToggle ?? <span className={`flex-shrink-0 flex ${isSelected && !editing ? 'text-accent' : 'text-text-dim'}`}>{icon}</span>
  const into = drop === 'into'

  return (
    <div
      ref={setRef}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={folder ? !!isOpen : undefined}
      tabIndex={0}
      data-testid={`tree-row-${node.kind}-${node.id}`}
      className={`relative flex items-center cursor-pointer select-none transition-colors duration-100 ${
        page
          ? `min-h-12 gap-3 pr-3 text-[15px] md:text-[14px] text-text ${isSelected && !editing ? 'bg-selected' : 'hover:bg-hover'}`
          : sheet
          ? `min-h-11 gap-3 pr-3 mx-2 rounded-lg text-[15px] ${isSelected && !editing ? 'bg-selected font-semibold' : 'active:bg-hover'}`
          : `h-[27px] gap-2 pr-2 rounded text-[13px] ${isSelected && !editing ? 'bg-selected text-text font-medium' : 'text-text hover:bg-hover'} group/row`
      } ${into ? '!bg-accent/15 ring-[1.5px] ring-inset ring-accent' : ''} ${dragging ? 'opacity-35' : ''}`}
      style={{ paddingLeft: indent }}
      onClick={() => onPick(row, isSelected, isOpen)}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(row, isSelected, isOpen) }
        else if (folder && e.key === 'ArrowRight' && !isOpen) onToggle(folder.id)
        else if (folder && e.key === 'ArrowLeft' && isOpen) onToggle(folder.id)
      }}
    >
      {drop === 'before' && <span aria-hidden="true" className="absolute left-1 right-1 -top-px h-[2px] rounded-full bg-accent" />}
      {drop === 'after' && <span aria-hidden="true" className="absolute left-1 right-1 -bottom-px h-[2px] rounded-full bg-accent" />}
      {isSelected && !sheet && !page && !editing && <span aria-hidden="true" className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-accent" />}
      {lead}
      {renaming
        ? <RenameInput name={label} sheet={sheet || page} onSave={name => onRename(node.id, name)} onDone={onRenameDone} />
        : info.sub != null
          ? (
            <span className="flex-1 min-w-0 leading-tight">
              <span className={`block truncate font-semibold ${isSelected && !editing ? 'text-accent' : ''}`}>{label}</span>
              <span className="block truncate text-[12px] text-text-dim">{info.sub}</span>
            </span>
          )
          : <span className={`flex-1 min-w-0 truncate ${page ? 'font-semibold' : ''} ${page && isSelected && !editing ? 'text-accent' : ''}`}>{label}</span>}
      {info.count != null && !editing && <span className={`flex-shrink-0 tabular-nums text-text-dim ${page ? 'text-[12px]' : 'text-[11px]'}`}>{info.count}</span>}
      {!editing && renderExtra?.(node)}
      {editing && node.fixed && <span aria-hidden="true" className={`flex-shrink-0 ${sheet || page ? 'w-9 h-9' : 'w-5 h-5'}`} />}
      {editing && !node.fixed && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          aria-label={`Drag ${label}`}
          className={`flex-shrink-0 flex items-center justify-center p-0 bg-transparent border-none rounded-none text-text-dim hover:text-text hover:bg-transparent touch-none cursor-grab ${sheet || page ? 'w-9 h-9' : 'w-5 h-5'}`}
          onClick={e => e.stopPropagation()}
          {...attributes}
          {...listeners}
        >
          <GripIcon size={sheet || page ? 18 : 13} />
        </button>
      )}
    </div>
  )
}

/**
 * The tag/folder tree in the Library filter (#263). No counts.
 * variant 'sidebar' (desktop, compact) or 'sheet' (phone, big touch rows).
 * Picking a row calls onSelect(filter). Picking a folder also opens it, so its
 * tags show right away; picking the selected folder again closes it. The
 * folder icon (drawn open or closed) only opens or closes it.
 * renderExtra(node) adds a control at the end of a row (the tag menu).
 *
 * editing (#275): rows get a drag handle instead of the menu and no longer
 * change the filter (a folder still opens and closes). With onRename(id, name)
 * (#283), tapping a tag turns its name into a box to rename it. Dropping a row calls
 * onDrop(drag, target): drag { kind, id, parentId }, target
 * { position: 'into', id } or { position: 'before'|'after', kind, id, parentId }.
 *
 * variant 'page' (#354): the Tags section's tree. Big rows; rowDetail(node)
 * gives { lead, sub, count } (a tag's symbol and album count, a folder's
 * tag count). Folders only open and close there; tags are picked.
 * folderPicks (#439): page-sized rows that pick folders like the sidebar does.
 * initiallyOpen: folder ids open from the start.
 */
export default function TagTree({ tree, selected, onSelect, variant = 'sidebar', renderExtra, editing = false, onDrop, onRename, rowDetail, folderPicks = false, initiallyOpen = [] }) {
  // selected: one filter, or a list of them (the Library filter, #439).
  const picked = Array.isArray(selected) ? selected : selected ? [selected] : []
  const trailTo = () => picked.flatMap(f => ancestorsOf(tree.folders, f) ?? [])
  const [open, setOpen] = useState(() => new Set([...initiallyOpen, ...trailTo()]))
  // A row picked from elsewhere (a tag link opening the Library filter)
  // shows: the folders on the way to it open.
  const pickedKey = picked.map(f => `${f.kind}:${f.id}`).join('|')
  const [shownFor, setShownFor] = useState(pickedKey)
  if (pickedKey !== shownFor) {
    setShownFor(pickedKey)
    const trail = trailTo()
    if (trail.some(id => !open.has(id))) setOpen(new Set([...open, ...trail]))
  }
  const [active, setActive] = useState(null) // the row being dragged
  const [over, setOver] = useState(null) // { key, position }
  const [renaming, setRenaming] = useState(null) // key of the tag row being renamed
  const sheet = variant === 'sheet'
  const page = variant === 'page'
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  )

  function toggle(id) {
    setOpen(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function pick(row, isSelected, isOpen) {
    const { folder, filter } = row
    if (editing) {
      if (folder) toggle(folder.id)
      else if (onRename) setRenaming(row.key)
      return
    }
    // A fixed folder ("No folder") only opens and closes; so do folders in
    // the page tree unless folderPicks (the Library filter sheet, #439).
    if (folder && ((page && !folderPicks) || folder.fixed)) {
      toggle(folder.id)
      return
    }
    if (folder) {
      if (!isOpen) toggle(folder.id)
      else if (isSelected) toggle(folder.id)
    }
    onSelect(filter)
  }

  function intent(e) {
    const { active: a, over: o } = e
    if (!o || o.id === a.id) return null
    // Pointer drags go by where the pointer is now; keyboard drags by the
    // middle of the moved row.
    const ev = e.activatorEvent
    const startY = ev?.touches?.[0]?.clientY ?? (typeof ev?.clientY === 'number' ? ev.clientY : null)
    const rect = a.rect.current.translated
    let y
    if (startY != null) y = startY + e.delta.y
    else if (rect) y = rect.top + rect.height / 2
    else return null
    const d = o.data.current
    return { key: o.id, position: dropPosition({ kind: d.kind, top: o.rect.top, height: o.rect.height, y, open: d.open }) }
  }

  function onDragEnd(e) {
    const where = intent(e)
    setActive(null)
    setOver(null)
    if (!where) return
    const a = e.active.data.current
    const d = e.over.data.current
    const target = where.position === 'into'
      ? { position: 'into', id: d.id }
      : { position: where.position, kind: d.kind, id: d.id, parentId: d.parentId }
    onDrop?.({ kind: a.kind, id: a.id, parentId: a.parentId }, target)
  }

  const iconSize = page ? 18 : sheet ? 17 : 14
  const rows = []
  function collect(nodes, depth, prefix, parentId) {
    for (const node of nodes) {
      const key = `${prefix}/${node.kind}-${node.id}`
      const filter = { kind: node.kind, id: node.id }
      if (node.kind === 'tag') {
        rows.push({ key, label: node.name, icon: <TagIcon size={iconSize} />, depth, filter, node, parentId })
      } else {
        rows.push({ key, label: node.name, icon: <FolderIcon size={iconSize} />, depth, filter, folder: node, node, parentId })
        // The dragged folder's own contents hide while it moves.
        if (open.has(node.id) && active?.key !== key) collect(node.children, depth + 1, key, node.id)
      }
    }
  }
  collect(tree.folders, 0, 'root', null)
  collect(tree.tags, 0, 'loose', null)

  const list = (
    <div role="tree" aria-label="Tags" className={sheet ? '' : page ? 'flex flex-col' : 'flex flex-col gap-px'}>
      {rows.map(row => (
        <Row
          key={row.key}
          row={row}
          sheet={sheet}
          page={page}
          detail={rowDetail}
          editing={editing}
          isSelected={picked.some(f => sameFilter(f, row.filter))}
          isOpen={row.folder && open.has(row.folder.id)}
          drop={over?.key === row.key ? over.position : null}
          dragging={active?.key === row.key}
          onPick={pick}
          onToggle={toggle}
          renderExtra={renderExtra}
          renaming={editing && renaming === row.key}
          onRename={onRename}
          onRenameDone={() => setRenaming(null)}
        />
      ))}
    </div>
  )

  if (!editing) return list

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={e => setActive(rows.find(r => r.key === e.active.id) ?? null)}
      onDragMove={e => setOver(intent(e))}
      onDragOver={e => setOver(intent(e))}
      onDragEnd={onDragEnd}
      onDragCancel={() => { setActive(null); setOver(null) }}
    >
      {list}
      {/* In a portal: the phone sheet is transformed, which would offset a
          fixed-position overlay inside it. */}
      {createPortal(
        <DragOverlay dropAnimation={null} zIndex={700}>
          {active && (
            // Set down and to the right of the pointer, so the row it would
            // land on (and its outline or line) stays in view.
            <div style={{ transform: sheet || page ? 'translate(28px, 26px)' : 'translate(24px, 22px)' }} className={`opacity-95 flex items-center bg-surface-2 border border-accent rounded shadow-[0_10px_24px_rgb(0_0_0/0.45)] text-text ${sheet || page ? 'min-h-11 px-4 gap-3 text-[15px]' : 'h-[27px] px-2 gap-2 text-[13px]'}`}>
              <span className="flex text-accent">{active.icon}</span>
              <span className="flex-1 min-w-0 truncate">{active.label}</span>
              <span className="flex text-text-dim"><GripIcon size={sheet || page ? 18 : 13} /></span>
            </div>
          )}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  )
}
