import { useEffect, useRef } from 'react'
import { PlusIcon } from '../icons'

/**
 * One field that finds tags and makes them (#462), wherever tags are picked:
 * the album's tag sheet and the Library filter. Typing narrows the tags shown
 * next to it (the caller filters); when no tag has the typed name, a Create
 * button sits right under the field, above the phone keyboard. Enter makes it
 * too.
 *
 * value / onChange: the text. exists: a tag already has this exact name.
 * onCreate(name): make the tag; the field then empties. focusAsk: a number
 * that, when it goes up, puts the cursor in the field (the + menu's New tag).
 */
export default function TagSearch({ value, onChange, exists, onCreate, focusAsk = 0, autoFocus = false, big = false, className = '' }) {
  const inputRef = useRef(null)
  useEffect(() => {
    if (focusAsk) inputRef.current?.focus()
  }, [focusAsk])
  const name = value.trim()
  const canCreate = !!name && !exists
  function create() {
    if (!canCreate) return
    onCreate(name)
    onChange('')
  }
  return (
    <div className={className}>
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        className={`w-full ${big ? '!text-base' : '!text-[13px] !py-1'}`}
        placeholder="Search tags"
        aria-label="Search tags"
        autoComplete="off"
        enterKeyHint="done"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); create() }
          // Escape empties the field first; with nothing typed it closes as usual.
          else if (e.key === 'Escape' && value) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation?.(); onChange('') }
        }}
      />
      {canCreate && (
        <button
          type="button"
          aria-label={`Create tag “${name}”`}
          // Keeps the keyboard up, so the next tag can be typed straight away.
          onPointerDown={e => e.preventDefault()}
          onMouseDown={e => e.preventDefault()}
          onClick={create}
          className={`mt-2 w-full flex items-center gap-2 rounded border border-accent bg-transparent text-accent font-semibold text-left hover:bg-hover active:bg-selected ${big ? 'min-h-11 px-3 text-[15px]' : 'min-h-8 px-2.5 text-[13px]'}`}
        >
          <span aria-hidden="true" className="flex flex-shrink-0"><PlusIcon size={big ? 14 : 11} /></span>
          <span className="min-w-0 truncate">Create “{name}”</span>
        </button>
      )}
    </div>
  )
}

/**
 * A tag's folders as a breadcrumb beside its name in search results (#462):
 * every folder on the way, each name cut short as room runs out.
 */
export function TagPath({ path, className = '' }) {
  if (!path?.length) return null
  return (
    <span data-testid="tag-path" className={`flex items-center min-w-0 text-text-dim ${className}`}>
      {path.map((name, i) => (
        <span key={i} className="contents">
          {i > 0 && <span aria-hidden="true" className="flex-shrink-0 px-1">›</span>}
          <span className="min-w-0 truncate">{name}</span>
        </span>
      ))}
    </span>
  )
}
