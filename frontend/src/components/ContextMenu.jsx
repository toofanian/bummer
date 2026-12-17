import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const MENU_W = 250
const ITEM_H = 44
const HEAD_H = 52
const GAP = 10
const EDGE = 12

/**
 * A long-press menu (#348), like the iOS one: the page dims and blurs, a
 * copy of what was pressed (`preview`, drawn over `rect`) lifts in place,
 * and a short list of actions opens next to it, below if it fits, else
 * above. A pick closes the menu and runs its action; a tap outside or
 * Escape just closes it.
 *
 * items: [{ key, label, icon, run }]
 */
export default function ContextMenu({ title, subtitle, rect, preview, previewClassName = '', items, onClose }) {
  const [lifted, setLifted] = useState(false)
  // The finger that opened the menu lifts over the backdrop, and its click
  // lands there: only a press that starts on the backdrop closes it.
  const pressed = useRef(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setLifted(true))
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(MENU_W, vw - EDGE * 2)
  const height = HEAD_H + items.length * ITEM_H
  // Lined up with the pressed thing's nearer edge, and kept on screen.
  const alignRight = rect.left + rect.width / 2 > vw / 2 && rect.width < vw / 2
  const left = Math.max(EDGE, Math.min(alignRight ? rect.right - width : rect.left, vw - width - EDGE))
  let place
  if (rect.bottom + GAP + height <= vh - EDGE) place = { top: rect.bottom + GAP }
  else if (rect.top - GAP - height >= EDGE) place = { bottom: vh - rect.top + GAP }
  else place = { bottom: EDGE }
  const fromBelow = 'top' in place

  return createPortal(
    <div className="fixed inset-0 z-[400] select-none" style={{ WebkitTouchCallout: 'none' }}>
      <div
        data-testid="context-menu-backdrop"
        className={`absolute inset-0 bg-black/45 backdrop-blur-md transition-opacity duration-200 ${lifted ? 'opacity-100' : 'opacity-0'}`}
        onPointerDown={() => { pressed.current = true }}
        onClick={() => { if (pressed.current) onClose() }}
      />
      {preview && (
        <div
          data-testid="context-menu-preview"
          aria-hidden="true"
          className={`absolute overflow-hidden shadow-[0_18px_40px_rgb(0_0_0/0.55)] transition-transform duration-200 ease-out pointer-events-none ${previewClassName}`}
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, transform: lifted ? `scale(${rect.width > vw / 2 ? 1.015 : 1.04})` : 'scale(1)' }}
        >
          {preview}
        </div>
      )}
      <div
        role="menu"
        aria-label={title}
        className={`absolute overflow-hidden rounded-xl bg-surface/95 backdrop-blur-xl border border-border shadow-[0_12px_32px_rgb(0_0_0/0.45)] transition-[opacity,transform] duration-200 ease-out ${
          lifted ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
        }`}
        style={{ left, width, ...place, transformOrigin: `${alignRight ? 'right' : 'left'} ${fromBelow ? 'top' : 'bottom'}` }}
      >
        <div className="px-4 flex flex-col justify-center border-b border-border leading-tight" style={{ height: HEAD_H }}>
          <div className="truncate text-[14px] font-semibold text-text">{title}</div>
          {subtitle && <div className="truncate text-[12px] text-text-dim mt-0.5">{subtitle}</div>}
        </div>
        {items.map((item, i) => (
          <button
            key={item.key}
            type="button"
            role="menuitem"
            className="w-full flex items-center gap-3 px-4 text-left text-[15px] text-text bg-transparent border-x-0 border-b-0 border-border rounded-none hover:bg-hover active:bg-selected"
            style={{ height: ITEM_H, borderTopWidth: i > 0 ? 1 : 0, borderTopStyle: 'solid' }}
            onClick={() => { onClose(); item.run() }}
          >
            <span className="flex-1 truncate">{item.label}</span>
            <span aria-hidden="true" className="flex w-5 justify-center text-text-dim">{item.icon}</span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
