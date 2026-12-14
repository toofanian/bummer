import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { ViewToggle } from './ViewToggle'

const iconBtn =
  'tap-target bg-transparent border-none p-1 rounded text-text-dim hover:text-text cursor-pointer flex items-center justify-center flex-shrink-0'

// Single-line header for the collections browser:
// [back] breadcrumb ............ [grid|list] [+]
// `path` is the folder chain from root to the current folder ([] at root).
export default function BrowserHeader({
  path,
  onNavigate,
  viewMode,
  onViewModeChange,
  onCreateCollection,
  onCreateFolder,
  onManageFolders,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [creating, setCreating] = useState(null) // null | 'collection' | 'folder'
  const [name, setName] = useState('')
  const menuRef = useRef(null)
  const current = path[path.length - 1] || null

  useEffect(() => {
    if (!menuOpen) return
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [menuOpen])

  function startCreate(kind) {
    setMenuOpen(false)
    setName('')
    setCreating(kind)
  }

  function finishCreate(submit) {
    const trimmed = name.trim()
    if (submit && trimmed) {
      if (creating === 'collection') onCreateCollection?.(trimmed)
      else onCreateFolder?.(trimmed)
    }
    setName('')
    setCreating(null)
  }

  return (
    <div className="flex items-center gap-1 px-2 md:px-3 py-2 max-md:py-0 max-md:h-[45px] border-b border-border flex-shrink-0 min-h-11">
      {current && (
        <button
          type="button"
          aria-label="Back"
          className={iconBtn}
          onClick={() => onNavigate(current.parent_tag_id ?? null)}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
      )}

      {creating ? (
        <input
          autoFocus
          className="flex-1 min-w-0 bg-surface-2 text-text border border-border rounded-full px-3 py-1 text-sm"
          placeholder={creating === 'collection' ? 'Collection name…' : 'Folder name…'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finishCreate(true)
            else if (e.key === 'Escape') finishCreate(false)
          }}
          onBlur={() => finishCreate(false)}
        />
      ) : current ? (
        <nav aria-label="Breadcrumb" className="flex-1 min-w-0 flex items-center gap-0.5 overflow-hidden">
          <button
            type="button"
            className="tap-target bg-transparent border-none p-0.5 text-sm text-text-dim hover:text-text cursor-pointer flex-shrink-0"
            onClick={() => onNavigate(null)}
          >
            Collections
          </button>
          {path.map((seg, i) => {
            const isLast = i === path.length - 1
            return (
              <Fragment key={seg.id}>
                <ChevronRight className="size-3.5 text-text-dim flex-shrink-0" aria-hidden="true" />
                {isLast ? (
                  <h1 aria-current="page" className="text-base font-semibold normal-case tracking-normal text-text truncate min-w-0">
                    {seg.name}
                  </h1>
                ) : (
                  <button
                    type="button"
                    className="bg-transparent border-none p-0.5 text-sm text-text-dim hover:text-text cursor-pointer truncate min-w-0 max-w-[30%]"
                    onClick={() => onNavigate(seg.id)}
                  >
                    {seg.name}
                  </button>
                )}
              </Fragment>
            )
          })}
        </nav>
      ) : (
        <h1 className="flex-1 min-w-0 text-base font-semibold normal-case tracking-normal text-text pl-1">Collections</h1>
      )}

      <ViewToggle value={viewMode} onChange={onViewModeChange} />

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-label="New"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className={iconBtn}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-1 z-50 min-w-44 bg-surface border border-border rounded-md shadow-lg py-1 flex flex-col"
          >
            {[
              ['New collection', () => startCreate('collection')],
              ['New folder', () => startCreate('folder')],
              ['Manage folders', () => { setMenuOpen(false); onManageFolders?.() }],
            ].map(([label, fn]) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                className="bg-transparent border-none rounded-none text-left text-sm text-text px-3 py-2 max-md:min-h-11 hover:bg-hover cursor-pointer"
                onClick={fn}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
