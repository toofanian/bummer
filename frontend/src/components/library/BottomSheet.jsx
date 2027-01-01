import { useContext, useEffect, useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { albumArtProps } from '../../lib/albumArt'
import { TitleSlot } from './sheetTitleSlot'

// How far the sheet must be dragged down before it closes.
const DISMISS_PX = 100


/**
 * Controls for the two ends of the enclosing sheet's title row (#439), such
 * as the Filter sheet's + New and Edit. Null outside a sheet.
 */
export function SheetTitleActions({ children }) {
  const slot = useContext(TitleSlot)
  return slot ? createPortal(children, slot) : null
}

// A quick flick closes it too: at least this far, at this speed (px per ms).
const FLICK_PX = 20
const FLICK_SPEED = 0.5
const FLICK_WINDOW_MS = 100
// The slide-out takes at most this long (less after a fast flick); onClose
// runs when it is done.
const OUT_MS = 300
const OUT_MIN_MS = 140
// A slow flick may take longer, so the sheet never outruns the finger.
const FLICK_MAX_MS = 450
// After a pick (open turns false) the new selection shows this long first.
const PICK_HOLD_MS = 140
// Slide-in, slide-out and the glide to a new height all use one decelerating
// curve (#332). It is fastest at its very start and only slows from there, so
// a moving sheet never speeds up a second time. Its starting speed is
// EASE_START_SPEED times its average speed.
const IN_MS = 300
const IN_EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)'
const EASE_START_SPEED = 3
// A sheet with a subject (#348): how far up the drag bar is pulled to fold
// the floating album into the header row, the row's height, the largest
// floating cover, the space kept clear above it (status bar and a margin)
// and the space its title and artist take under the cover.
const FOLD_PX = 120
const ROW_H = 57
const COVER_MAX = 200
const COVER_MIN = 72
const TOP_CLEAR = 72
const CAPTION_H = 72
const MORPH_MS = 260
// Swiping the sheet down to close, the floating subject follows it this far,
// then holds its place and shrinks and fades as the sheet goes on down.
const HOLD_PX = 24
const SHRINK_PX = 200
const FADE_PX = 160

/**
 * Phone bottom sheet (#263): a drag bar, a centered title and a divider, no
 * close or done button. It closes when dragged down, on a tap outside, on
 * Escape, or when the caller sets open={false} after a pick. Every close slides
 * the sheet down first and calls onClose once it is out of sight.
 *
 * `top` (px from the top of the screen) makes it start there and run to the
 * bottom; with `tall` it slides in from off screen as well. Without it the sheet is as tall as its contents, up to most of the
 * screen. Either way a dimmed layer covers the whole page behind it: a tap
 * there only closes the sheet, and nothing behind it scrolls.
 *
 * A sheet sized to its contents slides up in one motion, and if its contents
 * then change height it glides to the new height rather than jumping (#332).
 *
 * `subject` ({ image, title, subtitle }, #348) is what the sheet acts on, such
 * as an album. It floats above the sheet, cover and caption, in the room left
 * there. When the contents don't fit, or always with `grow`, pulling the drag
 * bar up folds it into a compact row under the title, and with `grow` the sheet
 * takes the room it left; pulling down floats it again. With no room above, it starts folded.
 */
// Whether `el`, or a list inside it that scrolls on its own, has more than it shows.
function overflows(el) {
  if (!el) return false
  const more = n => n.scrollHeight > n.clientHeight + 1
  if (more(el)) return true
  return [...el.querySelectorAll('*')].some(n => /auto|scroll/.test(getComputedStyle(n).overflowY) && more(n))
}

// The sheet's vertical offset as drawn right now, in px.
function currentY(el) {
  const t = getComputedStyle(el).transform || ''
  const m = t.match(/^matrix\(([^)]+)\)/)
  if (m) return parseFloat(m[1].split(',')[5]) || 0
  const y = t.match(/translateY\((-?[\d.]+)px\)/)
  return y ? parseFloat(y[1]) : 0
}

export default function BottomSheet({ title, onClose, open = true, top = null, tall = false, subject = null, grow = false, children, className = '' }) {
  const [drag, setDrag] = useState(0)
  const [titleSlot, setTitleSlot] = useState(null)
  const [shown, setShown] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [outMs, setOutMs] = useState(OUT_MS)
  const startRef = useRef(null)
  // Recent pointer samples, { y, t }, to tell a flick from a slow drag.
  const samplesRef = useRef([])
  // Mirrors startRef != null for rendering (refs can't be read during render).
  const [dragging, setDragging] = useState(false)
  const onCloseRef = useRef(onClose)
  useLayoutEffect(() => { onCloseRef.current = onClose })
  const leavingRef = useRef(false)
  const timers = useRef([])
  // Subject: folded into the header row, the floating cover's size, the
  // sheet's height before any fold, and until when a fold is animating.
  const [expanded, setExpanded] = useState(false)
  const [cover, setCover] = useState(COVER_MAX)
  const [baseH, setBaseH] = useState(0)
  const morphUntil = useRef(0)
  // Folding only helps when the sheet's contents don't fit: a drag up folds
  // the album away only then (set as each drag starts).
  const canFold = useRef(false)
  function setFold(next) {
    morphUntil.current = performance.now() + MORPH_MS + 60
    setExpanded(next)
  }

  // `speed` (px/ms) is the finger's speed on a flick: the slide-out starts at
  // that speed and eases to a stop off screen, in one motion (#332).
  function dismiss(hold = 0, speed = 0, dragged = 0) {
    if (leavingRef.current) return
    leavingRef.current = true
    let ms = OUT_MS
    const height = sheetRef.current?.offsetHeight || 0
    if (speed > 0 && height) {
      const left = Math.max(0, height - dragged)
      ms = Math.round(Math.min(FLICK_MAX_MS, Math.max(OUT_MIN_MS, (EASE_START_SPEED * left) / speed)))
    }
    timers.current.push(setTimeout(() => {
      setOutMs(ms)
      setLeaving(true)
      timers.current.push(setTimeout(() => onCloseRef.current?.(), ms))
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
    // Scrollable in the drag's direction: the body, or a list inside it that
    // scrolls on its own (the tag picker's list, #410), from the finger up.
    // A row that scrolls sideways (the Filter and Release notes tabs, #439)
    // takes only sideways drags: an up-and-down drag on a short tab would
    // otherwise reach the app behind (#482). `axis` is null when the drag's
    // direction isn't known, and then either kind counts.
    function scrollsUnder(target, axis) {
      if (!body || !body.contains(target)) return false
      for (let el = target; el; el = el.parentElement) {
        if (axis !== 'x' && el.scrollHeight > el.clientHeight + 1 && (el === body || /auto|scroll/.test(getComputedStyle(el).overflowY))) return true
        if (axis !== 'y' && el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true
        if (el === body) return false
      }
      return false
    }
    // Where the finger went down, and the direction its drag settled on.
    let start = null
    let axis = null
    function onStart(e) {
      const t = e.touches?.[0]
      start = t ? { x: t.clientX, y: t.clientY } : null
      axis = null
    }
    function block(e) {
      const t = e.touches?.[0]
      if (start && t && !axis) {
        const dx = Math.abs(t.clientX - start.x)
        const dy = Math.abs(t.clientY - start.y)
        if (dx !== dy) axis = dx > dy ? 'x' : 'y'
      }
      if (!scrollsUnder(e.target, axis) && e.cancelable) e.preventDefault()
    }
    const opts = { passive: false }
    sheet?.addEventListener('touchstart', onStart, { passive: true })
    scrim?.addEventListener('touchmove', block, opts)
    sheet?.addEventListener('touchmove', block, opts)
    return () => {
      scrim?.removeEventListener('touchmove', block, opts)
      sheet?.removeEventListener('touchmove', block, opts)
      sheet?.removeEventListener('touchstart', onStart, { passive: true })
    }
  }, [])

  // tall (#439): runs from `top` to the bottom like an anchored sheet, but
  // slides in from off screen like one sized to its contents.
  const anchored = top != null && !tall

  // The floating subject takes the room above the sheet, up to COVER_MAX.
  useLayoutEffect(() => {
    if (!subject) return
    const h = sheetRef.current?.offsetHeight || 0
    const room = window.innerHeight - h - TOP_CLEAR - CAPTION_H
    const size = Math.min(COVER_MAX, room)
    setBaseH(h)
    if (size < COVER_MIN) setExpanded(true)
    else setCover(size)
    // Measured once, as it opens: later height changes are the fold itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const glideRef = useRef({ shown, leaving, dragging })
  useLayoutEffect(() => { glideRef.current = { shown, leaving, dragging } })
  useEffect(() => {
    const sheet = sheetRef.current
    if (anchored || !sheet || typeof ResizeObserver === 'undefined') return undefined
    let prev = null
    // Runs after layout, before paint: the jump in height is never drawn.
    const ro = new ResizeObserver(() => {
      const h = sheet.offsetHeight
      const diff = prev == null ? 0 : h - prev
      prev = h
      const { shown: ok, leaving: out, dragging: held } = glideRef.current
      if (!diff || !ok || out || held || performance.now() < morphUntil.current) return
      // Put the top edge back where it was (the sheet may still be sliding
      // in), then ease from there to rest. The styles set here are the same
      // ones React renders at rest, so the next render leaves them alone.
      const rest = sheet.style.transform
      const transition = sheet.style.transition
      sheet.style.transition = 'none'
      sheet.style.transform = `translateY(${currentY(sheet) + diff}px)`
      void sheet.offsetHeight
      sheet.style.transition = transition
      sheet.style.transform = rest
    })
    ro.observe(sheet)
    return () => ro.disconnect()
  }, [anchored])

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
    // A sheet that grows (the Tags sheet, #464) always pulls up to full height.
    canFold.current = !!subject && (expanded || grow || overflows(bodyRef.current))
    startRef.current = e.clientY
    samplesRef.current = [{ y: e.clientY, t: performance.now() }]
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    if (startRef.current == null) return
    const t = performance.now()
    samplesRef.current = [...samplesRef.current.filter(p => t - p.t <= FLICK_WINDOW_MS), { y: e.clientY, t }]
    const dy = e.clientY - startRef.current
    setDrag(canFold.current ? dy : Math.max(0, dy))
  }
  function onPointerUp(e) {
    if (startRef.current == null) return
    const dy = e.clientY - startRef.current
    startRef.current = null
    setDragging(false)
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    // Speed over the last FLICK_WINDOW_MS of movement. The release itself
    // often comes a frame after the last move, at the same spot, so it counts
    // as a sample too.
    const now = performance.now()
    const recent = [...samplesRef.current, { y: e.clientY, t: now }].filter(p => now - p.t <= FLICK_WINDOW_MS)
    const first = recent[0]
    const speed = recent.length > 1 ? (e.clientY - first.y) / Math.max(1, now - first.t) : 0
    if (canFold.current && !expanded && (dy < -FOLD_PX * 0.3 || (dy < -FLICK_PX && speed < -FLICK_SPEED))) {
      setDrag(0)
      setFold(true)
      return
    }
    if (subject && expanded) {
      // Down past the fold and on by DISMISS_PX closes; less only unfolds.
      if (dy > FOLD_PX + DISMISS_PX) { dismiss(0, Math.max(0, speed), dy - FOLD_PX); return }
      setDrag(0)
      if (dy > FOLD_PX * 0.3 || (dy > FLICK_PX && speed > FLICK_SPEED)) setFold(false)
      return
    }
    if (dy > DISMISS_PX || (dy > FLICK_PX && speed > FLICK_SPEED)) dismiss(0, Math.max(0, speed), Math.max(0, dy))
    else setDrag(0)
  }

  const visible = shown && !leaving
  // Subject fold progress, 0 floating to 1 folded, following the finger.
  const fold = !subject
    ? 0
    : expanded
      ? Math.min(1, Math.max(0, 1 - drag / FOLD_PX))
      : Math.min(1, Math.max(0, -drag / FOLD_PX))
  const offset = !subject ? drag : expanded ? Math.max(0, drag - FOLD_PX) : Math.max(0, drag)
  const morph = dragging ? 'none' : `${MORPH_MS}ms ${IN_EASE}`
  // How far the subject holds back against the sheet moving down to close.
  const hold = leaving ? baseH + fold * ROW_H : Math.max(0, offset - HOLD_PX)
  const shrink = leaving ? 0.5 : Number((1 - Math.min(1, hold / SHRINK_PX) * 0.6).toFixed(3))
  const growBy = grow && baseH ? Math.max(0, Math.min(cover + CAPTION_H, window.innerHeight - baseH - TOP_CLEAR)) : 0
  const sheetStyle = {
    ...(anchored || tall ? { top, bottom: 0 } : { bottom: 0, maxHeight: subject ? '90dvh' : '80dvh' }),
    ...(growBy ? { height: baseH + fold * growBy } : {}),
    // In: an anchored sheet rises from just below with a fade; one sized to its
    // contents slides up from off screen, no fade. Out: slide all the way down.
    transform: leaving ? 'translateY(100%)' : `translateY(${shown ? `${offset}px` : (anchored ? '40px' : '100%')})`,
    opacity: anchored && !shown ? 0 : 1,
    transition: dragging
      ? 'none'
      : leaving
        ? `transform ${outMs}ms ${IN_EASE}`
        : anchored
          ? 'transform 0.22s ease-out, opacity 0.18s ease-out'
          : `transform ${IN_MS}ms ${IN_EASE}${growBy ? `, height ${MORPH_MS}ms ${IN_EASE}` : ''}`,
    pointerEvents: leaving ? 'none' : undefined,
  }

  return createPortal(
    <>
      <div
        ref={scrimRef}
        data-testid="sheet-scrim"
        className="fixed inset-0 z-[600] bg-scrim touch-none"
        style={{ opacity: visible ? 1 : 0, transition: leaving ? `opacity ${outMs}ms ${IN_EASE}` : `opacity ${IN_MS}ms ${IN_EASE}` }}
        onClick={() => dismiss()}
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-expanded={subject ? String(expanded) : undefined}
        className={`fixed left-0 right-0 z-[601] flex flex-col bg-surface rounded-t-2xl shadow-[0_-8px_30px_rgb(0_0_0/0.35)] ${className}`}
        style={sheetStyle}
      >
        {subject && (
          <div
            data-testid="sheet-subject"
            aria-hidden={fold === 1}
            className="absolute left-0 right-0 bottom-full mb-5 flex flex-col items-center pointer-events-none"
            style={{
              opacity: leaving ? 0 : Math.max(0, Math.min(1 - fold * 1.4, 1 - hold / FADE_PX)),
              transform: `translateY(${Math.round(fold * 48 - hold)}px) scale(${Number(((1 - 0.5 * fold) * shrink).toFixed(3))})`,
              transformOrigin: 'bottom center',
              transition: dragging
                ? 'none'
                : leaving
                  ? `opacity ${outMs}ms ${IN_EASE}, transform ${outMs}ms ${IN_EASE}`
                  : `opacity ${morph}, transform ${morph}`,
            }}
          >
            {subject.image
              ? <img {...albumArtProps(subject.image, 640)} alt="" className="object-cover rounded-md shadow-[0_12px_40px_rgb(0_0_0/0.5)]" style={{ width: cover, height: cover }} />
              : <div className="bg-surface-2 rounded-md" style={{ width: cover, height: cover }} />}
            <div className="mt-3 max-w-[85%] text-center leading-tight">
              <div className="truncate text-[17px] font-semibold text-white">{subject.title}</div>
              {subject.subtitle && <div className="truncate mt-0.5 text-sm text-white/70">{subject.subtitle}</div>}
            </div>
          </div>
        )}
        <div
          data-testid="sheet-drag-area"
          className="flex-shrink-0 touch-none cursor-grab"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="flex justify-center pt-2 pb-2.5">
            <span data-testid="sheet-grabber" className="block w-9 h-[5px] rounded-full bg-text-dim/50" />
          </div>
          <div className="relative text-center text-[15px] font-semibold text-text pb-2.5 border-b border-border">
            {title}
            {/* SheetTitleActions land here; a tap on them is not a drag. */}
            <div
              ref={setTitleSlot}
              className="absolute left-3 right-3 top-0 bottom-2.5 flex items-center text-left font-normal pointer-events-none [&>*]:pointer-events-auto"
              onPointerDown={e => { if (e.target !== e.currentTarget) e.stopPropagation() }}
            />
          </div>
        </div>
        {subject && (
          <div
            data-testid="sheet-subject-row"
            aria-hidden={fold === 0}
            className="flex-shrink-0 overflow-hidden"
            style={{ height: fold * ROW_H, opacity: fold, transition: dragging ? 'none' : `height ${morph}, opacity ${morph}` }}
          >
            <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border">
              {subject.image
                ? <img {...albumArtProps(subject.image, 40)} alt="" className="w-9 h-9 object-cover flex-shrink-0" />
                : <div className="w-9 h-9 bg-surface-2 flex-shrink-0" />}
              <div className="min-w-0 leading-tight">
                <div className="truncate font-semibold text-text text-[15px]">{subject.title}</div>
                {subject.subtitle && <div className="truncate text-xs text-text-dim">{subject.subtitle}</div>}
              </div>
            </div>
          </div>
        )}
        <div ref={bodyRef} data-testid="sheet-body" className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
          <TitleSlot.Provider value={titleSlot}>{children}</TitleSlot.Provider>
        </div>
      </div>
    </>,
    document.body,
  )
}
