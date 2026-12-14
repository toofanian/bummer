import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { ViewToggle } from './ViewToggle'

const iconBtn =
  'tap-target bg-transparent border-none p-1 rounded text-text-dim hover:text-text cursor-pointer flex items-center justify-center flex-shrink-0'

// Chrome for the collections browser. `children` is the page content.
// - Inside a folder, a top bar shows [back] and the breadcrumb. At root there
//   is no top bar (the Collections tab already says where you are).
// - The view toggle and + button float over the bottom-right of the content.
// - Creating a collection or folder shows a name input in the top bar.
// `path` is the folder chain from root to the current folder ([] at root).
export default function BrowserHeader({
  children,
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

  const showBar = creating || current

  return (
    <>
      {showBar && (
        <div data-testid="collections-top-bar" className="flex items-center gap-1 px-2 md:px-3 py-2 max-md:py-0 max-md:h-[45px] border-b border-border flex-shrink-0 min-h-11">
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
                className="tap-target bg-transparent border-none px-0.5 py-0 text-sm leading-5 text-text-dim hover:text-text cursor-pointer flex-shrink-0"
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
                      <h1 aria-current="page" className="m-0 px-0.5 text-sm leading-5 font-semibold normal-case tracking-normal text-text truncate min-w-0">
                        {seg.name}
                      </h1>
                    ) : (
                      <button
                        type="button"
                        className="bg-transparent border-none px-0.5 py-0 text-sm leading-5 text-text-dim hover:text-text cursor-pointer truncate min-w-0 max-w-[30%]"
                        onClick={() => onNavigate(seg.id)}
                      >
                        {seg.name}
                      </button>
                    )}
                  </Fragment>
                )
              })}
            </nav>
          ) : null}
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex flex-col">
        {children}
        <div
          data-testid="collections-floating-controls"
          className="absolute z-20 bottom-3 right-[calc(0.75rem+env(safe-area-inset-right,0px))] flex items-center gap-1 p-1 bg-surface border border-border rounded-xl shadow-lg"
        >
          <ViewToggle value={viewMode} onChange={onViewModeChange} />
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="New"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className={`${iconBtn} size-8 p-0`}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Plus className="size-5" aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 bottom-full mb-2 z-50 min-w-44 bg-surface border border-border rounded-md shadow-lg py-1 flex flex-col"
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
      </div>
    </>
  )
}
