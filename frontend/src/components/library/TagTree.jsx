import { useState } from 'react'
import { ChevronIcon, FolderIcon, TagIcon } from '../icons'
import { sameFilter } from '../../lib/libraryFilter'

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
 * The tag/folder tree in the Library filter (#263). No counts.
 * variant 'sidebar' (desktop, compact) or 'sheet' (phone, big touch rows).
 * Picking a row calls onSelect(filter). Picking a folder also opens it, so its
 * tags show right away; picking the selected folder again closes it. The
 * chevron only opens or closes.
 * renderExtra(node) adds a control at the end of a row (the tag menu).
 */
export default function TagTree({ tree, selected, onSelect, variant = 'sidebar', renderExtra }) {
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

  function pick(filter, folder, isSelected, isOpen) {
    if (folder) {
      if (!isOpen) toggle(folder.id)
      else if (isSelected) toggle(folder.id)
    }
    onSelect(filter)
  }

  function row({ key, label, icon, depth, filter, folder, node }) {
    const isSelected = sameFilter(selected, filter)
    const isOpen = folder && open.has(folder.id)
    const chevron = folder && (
      <button
        type="button"
        aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
        className={`tap-target flex-shrink-0 flex items-center justify-center bg-transparent border-none p-0 rounded-none text-text-dim hover:text-text hover:bg-transparent ${sheet ? 'w-8 h-8' : 'w-5 h-[27px] -ml-1'}`}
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
            : `h-[27px] gap-2 pr-2 rounded text-[13px] ${isSelected ? 'bg-selected text-text font-medium' : 'text-text hover:bg-hover'} group/row`
        }`}
        style={{ paddingLeft: indent }}
        onClick={() => pick(filter, folder, isSelected, isOpen)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(filter, folder, isSelected, isOpen) }
          else if (folder && e.key === 'ArrowRight' && !isOpen) toggle(folder.id)
          else if (folder && e.key === 'ArrowLeft' && isOpen) toggle(folder.id)
        }}
      >
        {isSelected && !sheet && <span aria-hidden="true" className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-accent" />}
        {!sheet && (chevron || <span className="w-4 flex-shrink-0" />)}
        <span className={`flex-shrink-0 flex ${isSelected ? 'text-accent' : 'text-text-dim'}`}>{icon}</span>
        <span className="flex-1 min-w-0 truncate">{label}</span>
        {sheet && chevron}
        {node && renderExtra?.(node)}
      </div>
    )
  }

  const iconSize = sheet ? 17 : 14
  function renderNodes(nodes, depth, prefix) {
    return nodes.flatMap(node => {
      const filter = { kind: node.kind, id: node.id }
      const key = `${prefix}/${node.kind}-${node.id}`
      if (node.kind === 'tag') {
        return [row({ key, label: node.name, icon: <TagIcon size={iconSize} />, depth, filter, node })]
      }
      const out = [row({ key, label: node.name, icon: <FolderIcon size={iconSize} filled={sheet} />, depth, filter, folder: node, node })]
      if (open.has(node.id)) out.push(...renderNodes(node.children, depth + 1, key))
      return out
    })
  }

  return (
    <div role="tree" aria-label="Tags" className={sheet ? '' : 'flex flex-col gap-px'}>
      {renderNodes(tree.folders, 0, 'root')}
      {renderNodes(tree.tags, 0, 'loose')}
    </div>
  )
}
