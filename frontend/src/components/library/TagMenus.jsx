import { useEffect, useRef, useState } from 'react'

// Shared by the Library filter (#263) and the Tags section (#354).

// A small popover menu of plain actions, closed by a click outside or Escape.
export function Menu({ label, items, onClose, align = 'right' }) {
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
          className={`w-full block text-left px-3 py-2 text-[13px] bg-transparent border-none rounded-none hover:bg-hover ${item.danger ? 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' : 'text-text'}`}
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

// A box for a new name, with a Create button beside it (#462): Enter or the
// button makes it. Leaving the box (closing the phone keyboard) keeps a typed
// name; only an empty box goes away. Escape cancels.
export function NameInput({ placeholder, what = 'item', onSubmit, onDone, big = false }) {
  const [name, setName] = useState('')
  const trimmed = name.trim()
  function submit() {
    if (!trimmed) return
    onSubmit(trimmed)
    onDone()
  }
  return (
    <div className="flex items-center gap-2 my-1">
      <input
        autoFocus
        className={`flex-1 min-w-0 ${big ? '!text-base' : '!text-[13px] !py-1'}`}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        enterKeyHint="done"
        value={name}
        onChange={e => setName(e.target.value)}
        onBlur={() => { if (!trimmed) onDone() }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); submit() }
          else if (e.key === 'Escape') { e.stopPropagation(); onDone() }
        }}
      />
      {trimmed && (
        <button
          type="button"
          aria-label={`Create ${what} “${trimmed}”`}
          onPointerDown={e => e.preventDefault()}
          onMouseDown={e => e.preventDefault()}
          onClick={submit}
          className={`flex-shrink-0 rounded border border-accent bg-transparent text-accent font-semibold hover:bg-hover active:bg-selected ${big ? 'min-h-11 px-3 text-[15px]' : 'min-h-7 px-2.5 text-[12px]'}`}
        >
          Create
        </button>
      )}
    </div>
  )
}
