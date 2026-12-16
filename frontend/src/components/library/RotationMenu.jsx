import { useEffect, useRef } from 'react'
import { ROTATION_LEVELS } from '../../lib/rotation'
import { CheckIcon } from '../icons'

const MENU_W = 168
const MENU_H = 200

/** Core / High / Low / Situational / No rotation (#312), the current one checked. */
export function RotationOptions({ value, onPick, sheet = false }) {
  const items = [...ROTATION_LEVELS, { value: null, label: 'No rotation' }]
  return items.map(item => {
    const on = (value ?? null) === item.value
    return (
      <div key={item.label}>
        {item.value === null && <div aria-hidden="true" className="h-px my-1 bg-border" />}
        <button
        type="button"
        role="menuitemradio"
        aria-checked={on}
        className={`w-full flex items-center gap-3 text-left bg-transparent border-none rounded-none ${
          sheet ? 'px-6 py-3 text-[15px] active:bg-hover hover:bg-transparent' : 'px-3 py-2 text-[13px] hover:bg-hover'
        } ${on ? 'text-accent font-semibold' : item.value === null ? 'text-text-dim' : 'text-text'}`}
        onClick={() => onPick(item.value)}
      >
        <span className="flex-1">{item.label}</span>
        {on && <span className="flex text-accent"><CheckIcon size={sheet ? 16 : 14} /></span>}
        </button>
      </div>
    )
  })
}

/**
 * Desktop: a small menu under the row's Rotation cell (`anchor` is its
 * bounding rect), closed by a pick, a click outside or Escape.
 */
export function RotationPopover({ anchor, value, onPick, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = e => { if (e.key === 'Escape') onClose() }
    // It is placed for the cell where it opened, so a scroll closes it.
    const onScroll = e => { if (!ref.current?.contains(e.target)) onClose() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const below = !anchor || anchor.bottom + MENU_H < vh
  const style = anchor
    ? {
      left: Math.max(8, anchor.left),
      width: MENU_W,
      ...(below ? { top: anchor.bottom + 4 } : { bottom: vh - anchor.top + 4 }),
    }
    : { left: 8, top: 8, width: MENU_W }
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Rotation"
      className="fixed z-[200] py-1 bg-surface border border-border rounded shadow-lg"
      style={style}
    >
      <RotationOptions value={value} onPick={onPick} />
    </div>
  )
}
