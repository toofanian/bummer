import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const CARD_W = 300
// The fade out; onClose runs once it is done.
const OUT_MS = 200

/**
 * A long-press menu (#348): the page dims and blurs and, in the middle of the
 * screen, what was pressed floats on its own (`preview`, e.g. the cover), its
 * title and subtitle under it as plain text, and the actions below those as a
 * row of symbols (each named for screen readers and on hover), no box. It
 * fades and scales in, and out the same way: a pick runs its action and
 * fades the card out; a tap outside or Escape just fades it out. `onClose`
 * runs once it is gone.
 *
 * items: [{ key, label, icon, run }]
 */
export default function ContextMenu({ title, subtitle, preview, items, onClose }) {
  const [shown, setShown] = useState(false)
  // While it fades out, taps go through to the page.
  const [gone, setGone] = useState(false)
  const leaving = useRef(false)
  const timer = useRef(null)
  // The finger that opened the menu lifts over it, and its click lands on
  // whatever is under it now: the backdrop or, with the card in the middle,
  // an action. Only a press that starts after the menu opened counts
  // (keyboard clicks, with no press, always do).
  const pressed = useRef(false)
  const pressedCard = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  const dismiss = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    setShown(false)
    setGone(true)
    timer.current = setTimeout(() => onCloseRef.current?.(), OUT_MS)
  }, [])

  useEffect(() => {
    const id = requestAnimationFrame(() => { if (!leaving.current) setShown(true) })
    const onKey = e => { if (e.key === 'Escape') dismiss() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('keydown', onKey)
    }
  }, [dismiss])
  useEffect(() => () => clearTimeout(timer.current), [])

  const fade = `transition-[opacity,transform] duration-200 ease-out ${shown ? 'opacity-100' : 'opacity-0'}`
  return createPortal(
    <div className={`fixed inset-0 z-[400] flex items-center justify-center p-4 select-none${gone ? ' pointer-events-none' : ''}`} style={{ WebkitTouchCallout: 'none' }}>
      <div
        data-testid="context-menu-backdrop"
        className={`absolute inset-0 bg-black/50 backdrop-blur-md ${fade}`}
        onPointerDown={() => { pressed.current = true }}
        onClick={() => { if (pressed.current) dismiss() }}
      />
      <div
        data-testid="context-menu-card"
        onPointerDown={() => { pressedCard.current = true }}
        className={`relative max-h-full overflow-y-auto overscroll-contain flex flex-col items-center ${fade} ${shown ? 'scale-100' : 'scale-95'}`}
        style={{ width: `min(${CARD_W}px, 100%)` }}
      >
        {preview && (
          <div data-testid="context-menu-preview" aria-hidden="true" className="w-full rounded-xl overflow-hidden shadow-[0_24px_60px_rgb(0_0_0/0.6)]">
            {preview}
          </div>
        )}
        <div className="w-full mt-4 text-center leading-tight">
          <div className="text-[17px] font-semibold text-white break-words">{title}</div>
          {subtitle && <div className="text-[14px] text-white/70 mt-1 break-words">{subtitle}</div>}
        </div>
        <div role="menu" aria-label={title} aria-orientation="horizontal" className="mt-5 flex flex-row flex-wrap justify-center gap-2">
          {items.map(item => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              aria-label={item.label}
              title={item.label}
              className="w-12 h-12 flex items-center justify-center p-0 text-white bg-transparent border-0 rounded-full hover:bg-white/10 active:bg-white/20"
              onClick={e => {
                if (e.detail > 0 && !pressedCard.current) return
                item.run()
                dismiss()
              }}
            >
              <span aria-hidden="true" className="flex">{item.icon}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
