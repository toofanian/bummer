import { useState, useMemo } from 'react'

// "⋯" menu on a label (#210) or artist (#228) page: Rename, Merge into…, Undo.
export default function GroupActionsMenu({ group, allGroups, noun = 'label', onRename, onMerge, onUndoAlias }) {
  const Noun = noun[0].toUpperCase() + noun.slice(1)
  const [mode, setMode] = useState(null) // null | 'menu' | 'rename' | 'merge'
  const [name, setName] = useState(group.name)
  const [query, setQuery] = useState('')

  const targets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allGroups
      .filter(g => g.kind === group.kind && g.key !== group.key)
      .filter(g => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [allGroups, group.key, group.kind, query])

  function close() {
    setMode(null)
    setQuery('')
  }

  function submitRename(e) {
    e.preventDefault()
    const next = name.trim()
    if (next && next !== group.name) onRename(group, next)
    close()
  }

  const itemClass = 'block w-full text-left px-3 py-2 text-sm text-text bg-transparent border-none cursor-pointer hover:bg-hover'

  return (
    <div className="relative">
      <button
        aria-label={`${Noun} options`}
        aria-expanded={mode !== null}
        className="w-8 h-8 rounded-full text-text-dim hover:text-text hover:bg-hover bg-transparent border-none cursor-pointer text-lg leading-none"
        onClick={() => (mode ? close() : setMode('menu'))}
      >
        ⋯
      </button>
      {mode && (
        <div className="absolute right-0 top-9 z-20 w-64 bg-surface border border-border rounded-lg shadow-lg overflow-hidden">
          {mode === 'menu' && (
            <div role="menu">
              <button role="menuitem" className={itemClass} onClick={() => { setName(group.name); setMode('rename') }}>
                Rename…
              </button>
              <button role="menuitem" className={itemClass} onClick={() => setMode('merge')}>
                Merge into…
              </button>
              {group.aliasedFrom?.map(src => (
                <button
                  key={src.rawKey}
                  role="menuitem"
                  className={itemClass}
                  onClick={() => { onUndoAlias(src.rawKey, src); close() }}
                >
                  {src.kind === 'rename' ? `Undo rename (was ${src.name})` : `Undo merge of ${src.name}`}
                </button>
              ))}
            </div>
          )}
          {mode === 'rename' && (
            <form onSubmit={submitRename} className="p-3 flex flex-col gap-2">
              <input
                aria-label={`New ${noun} name`}
                autoFocus
                maxLength={200}
                className="w-full px-2 py-1.5 text-sm rounded border border-border bg-surface-2 text-text"
                value={name}
                onChange={e => setName(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button type="button" className="text-sm text-text-dim bg-transparent border-none cursor-pointer" onClick={close}>Cancel</button>
                <button type="submit" className="text-sm font-semibold text-text bg-transparent border-none cursor-pointer">Save</button>
              </div>
            </form>
          )}
          {mode === 'merge' && (
            <div data-testid="merge-picker" className="p-2 flex flex-col gap-1">
              <input
                aria-label={`Search ${noun}s`}
                autoFocus
                placeholder={`Search ${noun}s`}
                className="w-full px-2 py-1.5 text-sm rounded border border-border bg-surface-2 text-text"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              <div className="max-h-64 overflow-y-auto">
                {targets.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-text-dim italic">No {noun}s</p>
                ) : targets.map(t => (
                  <button
                    key={t.key}
                    className={itemClass}
                    onClick={() => { onMerge(group, t.name); close() }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
