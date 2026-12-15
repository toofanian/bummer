import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// How far the sheet must be dragged down before it closes.
const DISMISS_PX = 100

/**
 * Phone bottom sheet (#263): a drag bar, a centered title and a divider, no
 * close or done button. It closes when dragged down, on a tap outside, on
 * Escape, or when the caller closes it after a pick.
 *
 * `top` (px from the top of the screen) makes it start there and run to the
 * bottom, leaving what is above it visible and undimmed. Without it the sheet
 * is as tall as its contents, up to most of the screen.
 */
export default function BottomSheet({ title, onClose, top = null, children, className = '' }) {
  const [drag, setDrag] = useState(0)
  const [shown, setShown] = useState(false)
  const startRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    function onKey(e) {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  function onPointerDown(e) {
    startRef.current = e.clientY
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
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (dy > DISMISS_PX) onClose?.()
    else setDrag(0)
  }

  const anchored = top != null
  const sheetStyle = {
    ...(anchored ? { top, bottom: 0 } : { bottom: 0, maxHeight: '80dvh' }),
    transform: `translateY(${shown ? drag : (anchored ? 40 : 100)}${shown ? 'px' : (anchored ? 'px' : '%')})`,
    opacity: shown ? 1 : 0,
    transition: startRef.current != null ? 'none' : 'transform 0.22s ease-out, opacity 0.18s ease-out',
  }

  return createPortal(
    <>
      <div
        data-testid="sheet-scrim"
        className="fixed left-0 right-0 bottom-0 z-[600] bg-scrim"
        style={{ top: anchored ? top : 0 }}
        onClick={onClose}
      />
      <div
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
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
          {children}
        </div>
      </div>
    </>,
    document.body,
  )
}
