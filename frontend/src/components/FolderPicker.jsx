import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Folder, FolderPlus } from 'lucide-react'
import { useIsMobile } from '../hooks/useIsMobile'
import { buildFolderTree, findNode } from '../lib/folderTree'
import { getFolderPath } from '../lib/folderContents'

// "Add to Folder" picker for a collection, modeled on iOS Photos "Add to
// Album": bottom sheet on phones, centred modal on Mac. Tapping a folder
// toggles membership immediately (the caller applies it optimistically);
// the chevron drills into subfolders; search spans every level.
export default function FolderPicker({ allFolders, selectedIds, onChange, onCreateFolder, onClose }) {
  const isMobile = useIsMobile()
  const [levelId, setLevelId] = useState(null)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  const tree = useMemo(() => buildFolderTree(allFolders || []), [allFolders])
  const selected = useMemo(() => new Set(selectedIds || []), [selectedIds])
  const levelNode = levelId ? findNode(tree, levelId) : null
  const trimmed = query.trim()

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(() => {
    if (trimmed) {
      const q = trimmed.toLowerCase()
      return (allFolders || [])
        .filter(t => t.name.toLowerCase().includes(q))
        .map(t => ({
          node: findNode(tree, t.id) || { ...t, children: [] },
          path: getFolderPath(allFolders, t.id).slice(0, -1).map(p => p.name).join(' › '),
        }))
    }
    return (levelNode ? levelNode.children : tree).map(node => ({ node, path: '' }))
  }, [trimmed, allFolders, tree, levelNode])

  // How many folders strictly below `node` hold the collection.
  function countInside(node) {
    let n = 0
    const walk = (x) => x.children.forEach(c => { if (selected.has(c.id)) n += 1; walk(c) })
    walk(node)
    return n
  }

  function toggle(id) {
    const ids = selectedIds || []
    onChange?.(selected.has(id) ? ids.filter(x => x !== id) : [...ids, id])
  }

  async function create(name, parentId) {
    const clean = name.trim()
    if (!clean) return
    const created = await onCreateFolder?.(clean, parentId)
    if (created?.id) onChange?.([...(selectedIds || []), created.id])
  }

  const exactMatch = trimmed && (allFolders || []).some(t => t.name.toLowerCase() === trimmed.toLowerCase())
  const rowBase =
    'w-full flex items-center gap-3 px-4 min-h-[44px] py-2 bg-transparent border-0 rounded-none text-left text-sm text-text cursor-pointer hover:bg-surface-2'

  return (
    <div className="fixed inset-0 z-[500]">
      <div data-testid="folder-picker-backdrop" className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add to Folder"
        className={`fixed z-[501] flex flex-col bg-surface border border-border shadow-xl overflow-hidden ${
          isMobile
            ? 'left-0 right-0 bottom-0 rounded-t-xl max-h-[80dvh]'
            : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] max-h-[70vh] rounded-[3px]'
        }`}
        style={isMobile ? { paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}
      >
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border flex-shrink-0">
          {levelNode && !trimmed ? (
            <button
              type="button"
              aria-label="Back"
              className="bg-transparent border-none p-1 text-text-dim hover:text-text cursor-pointer flex items-center"
              onClick={() => setLevelId(levelNode.parent_tag_id ?? null)}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
          ) : (
            <span className="w-7" aria-hidden="true" />
          )}
          <h2 className="flex-1 min-w-0 text-center text-sm font-semibold normal-case tracking-normal font-sans text-text truncate">
            {levelNode && !trimmed ? levelNode.name : 'Add to Folder'}
          </h2>
          <button
            type="button"
            className="bg-transparent border-none px-2 py-1 text-sm font-semibold text-text cursor-pointer"
            onClick={onClose}
          >
            Done
          </button>
        </div>

        <div className="px-3 py-2 border-b border-border flex-shrink-0">
          <input
            type="search"
            aria-label="Search folders"
            placeholder="Search folders"
            className={`w-full bg-surface-2 text-text border border-border rounded-[3px] px-3 py-1.5 ${isMobile ? 'text-base' : 'text-sm'}`}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        <div data-testid="folder-picker-list" className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          {!trimmed && (creating ? (
            <div className="flex items-center gap-3 px-4 min-h-[44px] py-2 border-b border-border">
              <FolderPlus className="size-5 text-text-dim flex-shrink-0" aria-hidden="true" />
              <input
                autoFocus
                placeholder="Folder name…"
                className="flex-1 min-w-0 bg-transparent text-text border-b border-accent outline-none text-sm py-1"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={async e => {
                  if (e.key === 'Enter') {
                    const name = newName
                    setNewName('')
                    setCreating(false)
                    await create(name, levelId)
                  } else if (e.key === 'Escape') {
                    e.stopPropagation()
                    setNewName('')
                    setCreating(false)
                  }
                }}
                onBlur={() => { setNewName(''); setCreating(false) }}
              />
            </div>
          ) : (
            <button type="button" className={`${rowBase} border-b border-border text-text-dim`} onClick={() => setCreating(true)}>
              <FolderPlus className="size-5 flex-shrink-0" aria-hidden="true" />
              <span>New folder</span>
            </button>
          ))}

          {rows.map(({ node, path }) => {
            const isIn = selected.has(node.id)
            const hasChildren = node.children && node.children.length > 0
            const inside = hasChildren ? countInside(node) : 0
            return (
              <div key={node.id} className="flex items-stretch border-b border-border">
                <button
                  type="button"
                  aria-pressed={isIn}
                  aria-label={isIn ? `${node.name} (in folder)` : node.name}
                  className={rowBase}
                  onClick={() => toggle(node.id)}
                >
                  <Folder className="size-5 text-text-dim flex-shrink-0" aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{node.name}</span>
                    {path && <span className="block truncate text-xs text-text-dim">{path}</span>}
                  </span>
                  {inside > 0 && <span className="text-xs text-text-dim flex-shrink-0">{inside} inside</span>}
                  {isIn && <Check className="size-5 text-text flex-shrink-0" aria-hidden="true" />}
                </button>
                {hasChildren && !trimmed && (
                  <button
                    type="button"
                    aria-label={`Open ${node.name}`}
                    className="bg-transparent border-0 border-l border-border rounded-none px-3 min-w-[44px] flex items-center justify-center text-text-dim hover:text-text hover:bg-surface-2 cursor-pointer"
                    onClick={() => setLevelId(node.id)}
                  >
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )
          })}

          {trimmed && !exactMatch && (
            <button type="button" className={`${rowBase} text-text-dim`} onClick={() => { const n = trimmed; setQuery(''); create(n, null) }}>
              <FolderPlus className="size-5 flex-shrink-0" aria-hidden="true" />
              <span>{`Create folder "${trimmed}"`}</span>
            </button>
          )}
          {!trimmed && rows.length === 0 && (
            <p className="px-4 py-3 text-sm text-text-dim italic">No folders here yet</p>
          )}
        </div>
      </div>
    </div>
  )
}
