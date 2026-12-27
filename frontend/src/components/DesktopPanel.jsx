import { useCallback, useEffect, useId, useRef, useState } from 'react'

const PANEL_MS = 200

// Desktop: a centered panel that fades and scales in, and back out on close
// (release notes, #382; library export, #442). Phones use BottomSheet.
// Setting `open` to false closes it the same way as Done (exit, then onClose).
export default function DesktopPanel({ title, onClose, open = true, closeLabel = 'Done', children }) {
  const titleId = useId()
  const [shown, setShown] = useState(false)
  const [closing, setClosing] = useState(false)
  const timer = useRef(null)
  const close = useCallback(() => {
    if (timer.current) return
    setClosing(true)
    timer.current = setTimeout(onClose, PANEL_MS)
  }, [onClose])
  useEffect(() => {
    if (!open && !timer.current) timer.current = setTimeout(onClose, PANEL_MS)
  }, [open, onClose])
  const leaving = closing || !open

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
    }
  }, [close])
  useEffect(() => () => clearTimeout(timer.current), [])

  const visible = shown && !leaving
  const ease = `${PANEL_MS}ms cubic-bezier(0.2, 0.6, 0.35, 1)`
  return (
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center bg-scrim p-5"
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${ease}` }}
      onClick={e => { if (e.target === e.currentTarget) close() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-surface border border-border rounded-2xl w-full max-w-lg max-h-[80vh] flex flex-col shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        style={{ transform: visible ? 'none' : 'translateY(12px) scale(0.97)', transition: `transform ${ease}` }}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
          <h2 id={titleId} className="m-0 font-display text-[22px] leading-none font-bold uppercase tracking-[0.02em] text-text">{title}</h2>
          <button
            type="button"
            onClick={close}
            className="h-9 px-2 -mr-2 font-sans text-[15px] font-semibold text-accent bg-transparent border-none hover:opacity-80"
          >
            {closeLabel}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
          {children}
        </div>
      </div>
    </div>
  )
}
