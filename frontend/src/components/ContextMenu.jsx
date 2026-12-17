import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const CARD_W = 300
// The cover's grow out of the pressed tile and its shrink back.
const IN_MS = 320
const OUT_MS = 240
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

// The transform that draws `el` (at rest at rect `to`) over rect `from`.
function toward(from, to) {
  const sx = (from.width / to.width).toFixed(4)
  const sy = (from.height / to.height).toFixed(4)
  return `translate(${Math.round(from.left - to.left)}px, ${Math.round(from.top - to.top)}px) scale(${sx}, ${sy})`
}

// The rect of `el` with any transform on it left out.
function restRect(el) {
  const t = el.style.transform
  el.style.transform = 'none'
  const r = el.getBoundingClientRect()
  el.style.transform = t
  return r
}

/**
 * A long-press menu (#348): the page dims and blurs and, in the middle of the
 * screen, what was pressed floats on its own (`preview`, e.g. the cover), its
 * title and subtitle under it as plain text, and the actions below those as
 * one row of symbols (each named for screen readers and on hover), no box.
 *
 * With `origin` (the pressed tile's cover) the preview grows out of it on
 * open and shrinks back into it on close, while the tile itself is hidden;
 * the words and symbols fade. A pick runs its action and closes; a tap
 * outside or Escape just closes. `onClose` runs once it is gone.
 *
 * items: [{ key, label, icon, run }] or, for a choice (e.g. one of several
 * artists), [{ key, label, icon, choices: [{ key, label, run }] }]: tapping
 * it swaps the row for the choices by name.
 */
export default function ContextMenu({ title, subtitle, preview, origin = null, items, onClose }) {
  const [shown, setShown] = useState(false)
  // While it closes, taps go through to the page.
  const [gone, setGone] = useState(false)
  const [picking, setPicking] = useState(null)
  const leaving = useRef(false)
  const timer = useRef(null)
  const previewRef = useRef(null)
  // The finger that opened the menu lifts over it, and its click lands on
  // whatever is under it now: the backdrop or, with the card in the middle,
  // an action. Only a press that starts after the menu opened counts
  // (keyboard clicks, with no press, always do).
  const pressed = useRef(false)
  const pressedCard = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  // The pressed tile's cover, hidden while its copy floats.
  const originRef = useRef(origin)
  const showTile = useCallback(() => { if (originRef.current) originRef.current.style.visibility = '' }, [])

  // Where the cover starts and ends: over the tile, or nowhere special.
  const overTile = useCallback(() => {
    const el = previewRef.current
    const tile = originRef.current
    if (!tile || !el) return null
    const from = tile.getBoundingClientRect()
    const to = restRect(el)
    if (!from.width || !to.width) return null
    return toward(from, to)
  }, [])

  const dismiss = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    const el = previewRef.current
    const back = overTile()
    if (el && back) {
      el.style.transition = `transform ${OUT_MS}ms ${EASE}`
      el.style.transform = back
    }
    setShown(false)
    setGone(true)
    timer.current = setTimeout(() => { showTile(); onCloseRef.current?.() }, OUT_MS)
  }, [overTile, showTile])

  // Drawn first over the tile, then eased to rest.
  useLayoutEffect(() => {
    const el = previewRef.current
    const start = overTile()
    if (el && start) {
      el.style.transition = 'none'
      el.style.transform = start
    }
    if (originRef.current) originRef.current.style.visibility = 'hidden'
    return showTile
  }, [overTile, showTile])

  useEffect(() => {
    let id2 = 0
    const id = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => {
        if (leaving.current) return
        const el = previewRef.current
        if (el) {
          el.style.transition = `transform ${IN_MS}ms ${EASE}`
          el.style.transform = 'none'
        }
        setShown(true)
      })
    })
    const onKey = e => { if (e.key === 'Escape') dismiss() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(id)
      cancelAnimationFrame(id2)
      document.removeEventListener('keydown', onKey)
    }
  }, [dismiss])
  useEffect(() => () => clearTimeout(timer.current), [])

  const fade = `transition-opacity ease-out ${shown ? 'opacity-100 duration-300' : 'opacity-0 duration-200'}`
  const choosing = items.find(i => i.key === picking)?.choices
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
        className="relative max-h-full flex flex-col items-center"
        style={{ width: `min(${CARD_W}px, 100%)` }}
      >
        {preview && (
          <div
            ref={previewRef}
            data-testid="context-menu-preview"
            aria-hidden="true"
            className="w-full rounded-xl overflow-hidden shadow-[0_24px_60px_rgb(0_0_0/0.6)]"
            style={{ transformOrigin: '0 0' }}
          >
            {preview}
          </div>
        )}
        <div className={`w-full mt-4 text-center leading-tight ${fade}`}>
          <div className="text-[17px] font-semibold text-white break-words">{title}</div>
          {subtitle && <div className="text-[14px] text-white/70 mt-1 break-words">{subtitle}</div>}
        </div>
        <div
          role="menu"
          aria-label={title}
          aria-orientation="horizontal"
          className={`mt-5 max-w-[100vw] flex flex-row flex-nowrap items-center gap-2 overflow-x-auto ${choosing ? 'justify-start px-4' : 'justify-center'} ${fade}`}
        >
          {choosing
            ? choosing.map(c => (
              <button
                key={c.key}
                type="button"
                role="menuitem"
                className="flex-none h-11 px-4 text-[15px] font-semibold text-white bg-white/15 border-0 rounded-full whitespace-nowrap hover:bg-white/25 active:bg-white/30"
                onClick={e => {
                  if (e.detail > 0 && !pressedCard.current) return
                  c.run()
                  dismiss()
                }}
              >
                {c.label}
              </button>
            ))
            : items.map(item => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                aria-label={item.label}
                title={item.label}
                className="flex-none w-12 h-12 flex items-center justify-center p-0 text-white bg-transparent border-0 rounded-full hover:bg-white/10 active:bg-white/20"
                onClick={e => {
                  if (e.detail > 0 && !pressedCard.current) return
                  if (item.choices) setPicking(item.key)
                  else { item.run(); dismiss() }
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
