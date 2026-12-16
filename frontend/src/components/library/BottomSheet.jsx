import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

// How far the sheet must be dragged down before it closes.
const DISMISS_PX = 100
// The slide-out takes this long; onClose runs when it is done.
const OUT_MS = 220
// After a pick (open turns false) the new selection shows this long first.
const PICK_HOLD_MS = 140

/**
 * Phone bottom sheet (#263): a drag bar, a centered title and a divider, no
 * close or done button. It closes when dragged down, on a tap outside, on
 * Escape, or when the caller sets open={false} after a pick. Every close slides
 * the sheet down first and calls onClose once it is out of sight.
 *
 * `top` (px from the top of the screen) makes it start there and run to the
 * bottom. Without it the sheet is as tall as its contents, up to most of the
 * screen. Either way a dimmed layer covers the whole page behind it: a tap
 * there only closes the sheet, and nothing behind it scrolls.
 */
export default function BottomSheet({ title, onClose, open = true, top = null, children, className = '' }) {
  const [drag, setDrag] = useState(0)
  const [shown, setShown] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const startRef = useRef(null)
  // Mirrors startRef != null for rendering (refs can't be read during render).
  const [dragging, setDragging] = useState(false)
  const onCloseRef = useRef(onClose)
  useLayoutEffect(() => { onCloseRef.current = onClose })
  const leavingRef = useRef(false)
  const timers = useRef([])

  function dismiss(hold = 0) {
    if (leavingRef.current) return
    leavingRef.current = true
    timers.current.push(setTimeout(() => {
      setLeaving(true)
      timers.current.push(setTimeout(() => onCloseRef.current?.(), OUT_MS))
    }, hold))
  }
  const dismissRef = useRef(dismiss)
  useLayoutEffect(() => { dismissRef.current = dismiss })

  useEffect(() => {
    if (!open) dismissRef.current(PICK_HOLD_MS)
  }, [open])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // While a sheet is up nothing behind it scrolls: a drag on the scrim, or on
  // a part of the sheet that has nothing to scroll, is swallowed instead of
  // reaching the page (iOS would otherwise scroll the list behind).
  const scrimRef = useRef(null)
  const sheetRef = useRef(null)
  const bodyRef = useRef(null)
  useEffect(() => {
    const scrim = scrimRef.current
    const sheet = sheetRef.current
    const body = bodyRef.current
    function block(e) {
      const scrollable = body && body.contains(e.target) && body.scrollHeight > body.clientHeight
      if (!scrollable && e.cancelable) e.preventDefault()
    }
    const opts = { passive: false }
    scrim?.addEventListener('touchmove', block, opts)
    sheet?.addEventListener('touchmove', block, opts)
    return () => {
      scrim?.removeEventListener('touchmove', block, opts)
      sheet?.removeEventListener('touchmove', block, opts)
    }
  }, [])

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    function onKey(e) {
      if (e.key === 'Escape') dismissRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  function onPointerDown(e) {
    startRef.current = e.clientY
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    if (startRef.current == null) return
    setDrag(Math.max(0, e.clientY - startRef.current))
  }
  function onPointerUp(e) {
    if (startRef.current == null) return
    const dy = e.clientY - startRef.current
    startRef.current = null
    setDragging(false)
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (dy > DISMISS_PX) dismiss()
    else setDrag(0)
  }

  const anchored = top != null
  const visible = shown && !leaving
  const sheetStyle = {
    ...(anchored ? { top, bottom: 0 } : { bottom: 0, maxHeight: '80dvh' }),
    // In: slide up from just below. Out: slide all the way down.
    transform: leaving ? 'translateY(100%)' : `translateY(${shown ? `${drag}px` : (anchored ? '40px' : '100%')})`,
    opacity: shown && !leaving ? 1 : leaving ? 1 : 0,
    transition: dragging
      ? 'none'
      : leaving
        ? `transform ${OUT_MS}ms cubic-bezier(0.4, 0, 1, 1)`
        : 'transform 0.22s ease-out, opacity 0.18s ease-out',
    pointerEvents: leaving ? 'none' : undefined,
  }

  return createPortal(
    <>
      <div
        ref={scrimRef}
        data-testid="sheet-scrim"
        className="fixed inset-0 z-[600] bg-scrim touch-none"
        style={{ opacity: visible ? 1 : 0, transition: `opacity ${OUT_MS}ms ease-out` }}
        onClick={() => dismiss()}
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`fixed left-0 right-0 z-[601] flex flex-col bg-surface rounded-t-2xl shadow-[0_-8px_30px_rgb(0_0_0/0.35)] ${className}`}
        style={sheetStyle}
      >
        <div
          data-testid="sheet-drag-area"
          className="flex-shrink-0 touch-none cursor-grab"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="flex justify-center pt-2 pb-1">
            <span data-testid="sheet-grabber" className="block w-9 h-[5px] rounded-full bg-text-dim/50" />
          </div>
          <div className="text-center text-[15px] font-semibold text-text pb-2.5 border-b border-border">{title}</div>
        </div>
        <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
          {children}
        </div>
      </div>
    </>,
    document.body,
  )
}
