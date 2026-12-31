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

export function NameInput({ placeholder, onSubmit, onDone }) {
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

