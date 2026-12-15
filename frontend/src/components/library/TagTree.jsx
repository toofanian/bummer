import { useState } from 'react'
import { AllAlbumsIcon, ChevronIcon, FolderIcon, TagIcon } from '../icons'

const sameFilter = (a, b) => (!a && !b) || (a && b && a.kind === b.kind && a.id === b.id)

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

/**
 * The tag/folder tree that filters the Library (#263). No counts.
 * variant 'sidebar' (desktop, compact) or 'sheet' (phone, big touch rows with
 * Folders / Tags sections). Picking a row calls onSelect(filter | null);
 * the chevron opens or closes a folder.
 */
export default function TagTree({ tree, selected, onSelect, variant = 'sidebar' }) {
  const [open, setOpen] = useState(() => new Set(ancestorsOf(tree.folders, selected) ?? []))
  const sheet = variant === 'sheet'

  function toggle(id) {
    setOpen(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function row({ key, label, icon, depth, filter, folder }) {
    const isSelected = sameFilter(selected, filter)
    const isOpen = folder && open.has(folder.id)
    const chevron = folder && (
      <button
        type="button"
        aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
        className={`tap-target flex-shrink-0 flex items-center justify-center bg-transparent border-none p-0 rounded-none text-text-dim hover:text-text hover:bg-transparent ${sheet ? 'w-8 h-8' : 'w-4 h-4'}`}
        onClick={e => { e.stopPropagation(); toggle(folder.id) }}
      >
        <ChevronIcon size={sheet ? 14 : 10} direction={isOpen ? 'down' : 'right'} />
      </button>
    )
    const indent = sheet ? 16 + depth * 18 : 6 + depth * 14
    return (
      <div
        key={key}
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={folder ? !!isOpen : undefined}
        tabIndex={0}
        className={`relative flex items-center cursor-pointer select-none transition-colors duration-100 ${
          sheet
            ? `min-h-11 gap-3 pr-3 mx-2 rounded-lg text-[15px] ${isSelected ? 'bg-selected font-semibold' : 'active:bg-hover'}`
            : `h-[27px] gap-2 pr-2 rounded text-[13px] ${isSelected ? 'bg-selected text-text font-medium' : 'text-text hover:bg-hover'}`
        }`}
        style={{ paddingLeft: indent }}
        onClick={() => onSelect(filter)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(filter) }
          else if (folder && e.key === 'ArrowRight' && !isOpen) toggle(folder.id)
          else if (folder && e.key === 'ArrowLeft' && isOpen) toggle(folder.id)
        }}
      >
        {isSelected && !sheet && <span aria-hidden="true" className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-accent" />}
        {!sheet && (chevron || <span className="w-4 flex-shrink-0" />)}
        <span className={`flex-shrink-0 flex ${isSelected ? 'text-accent' : 'text-text-dim'}`}>{icon}</span>
        <span className="flex-1 min-w-0 truncate">{label}</span>
        {sheet && chevron}
      </div>
    )
  }

  const iconSize = sheet ? 17 : 14
  function renderNodes(nodes, depth, prefix) {
    return nodes.flatMap(node => {
      const filter = { kind: node.kind, id: node.id }
      const key = `${prefix}/${node.kind}-${node.id}`
      if (node.kind === 'tag') {
        return [row({ key, label: node.name, icon: <TagIcon size={iconSize} />, depth, filter })]
      }
      const out = [row({ key, label: node.name, icon: <FolderIcon size={iconSize} filled={sheet} />, depth, filter, folder: node })]
      if (open.has(node.id)) out.push(...renderNodes(node.children, depth + 1, key))
      return out
    })
  }

  const sectionHead = text => (
    <div className="px-6 pt-4 pb-1.5 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">{text}</div>
  )

  return (
    <div role="tree" aria-label="Tags" className={sheet ? 'py-2' : 'flex flex-col gap-px'}>
      {row({ key: 'all', label: 'All albums', icon: <AllAlbumsIcon size={iconSize} />, depth: 0, filter: null })}
      {!sheet && <div className="my-2 mx-1 border-t border-border" />}
      {sheet && tree.folders.length > 0 && sectionHead('Folders')}
      {renderNodes(tree.folders, 0, 'root')}
      {sheet && tree.tags.length > 0 && sectionHead('Tags')}
      {renderNodes(tree.tags, 0, 'loose')}
    </div>
  )
}
