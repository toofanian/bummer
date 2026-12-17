import { useEffect, useRef, useState } from 'react'
import BottomSheet from './BottomSheet'
import { ROTATION_LEVELS } from '../../lib/rotation'
import { albumArtProps } from '../../lib/albumArt'
import { CheckIcon } from '../icons'

const MENU_W = 184
const MENU_H = 200

const LIT = { high: 2, low: 1 }
// Bottom, middle and top chevron, as filled shapes in a 16×16 box.
const CHEVRON_Y = [14.5, 10.25, 6]

/**
 * A level's symbol (#312), like rank insignia: a solid star for Core (#333),
 * three chevron slots lit from the bottom for High (two) and Low (one) with
 * the rest faint, and a solid diamond for Situational. Nothing for no level.
 */
export function RotationSymbol({ level, size = 16 }) {
  if (level === 'core') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" data-rotation-symbol={level}>
        <path
          data-shape="star"
          d="M8 1.2 9.9 5.6 14.6 6 11 9.1 12.1 13.8 8 11.3 3.9 13.8 5 9.1 1.4 6 6.1 5.6Z"
          fill="currentColor"
        />
      </svg>
    )
  }
  if (level === 'situational') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" data-rotation-symbol={level}>
        <path d="M8 2.5 13.5 8 8 13.5 2.5 8Z" fill="currentColor" />
      </svg>
    )
  }
  const lit = LIT[level]
  if (!lit) return null
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" data-rotation-symbol={level}>
      {CHEVRON_Y.map((y, i) => (
        <path
          key={y}
          d={`M2 ${y} 8 ${y - 4.5} 14 ${y} 14 ${y - 2.4} 8 ${y - 6.9} 2 ${y - 2.4}Z`}
          fill="currentColor"
          opacity={i < lit ? 1 : 0.22}
        />
      ))}
    </svg>
  )
}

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
        <span className={`w-4 flex justify-center ${on ? 'text-accent' : 'text-text'}`}>
          <RotationSymbol level={item.value} size={sheet ? 18 : 16} />
        </span>
        <span className="flex-1">{item.label}</span>
        {on && <span className="flex text-accent"><CheckIcon size={sheet ? 16 : 14} /></span>}
        </button>
      </div>
    )
  })
}

/**
 * The phone Rotation sheet's body: the album it sets on top (cover, title,
 * artist), like the Tags sheet, then the levels.
 */
export function RotationSheetBody({ album, value, onPick }) {
  return (
    <>
      {album && (
        <div data-testid="rotation-subject" className="flex items-center gap-3 px-4 py-2.5 border-b border-border">
          {album.image_url
            ? <img {...albumArtProps(album.image_url, 40)} alt="" className="w-9 h-9 object-cover flex-shrink-0" />
            : <div className="w-9 h-9 bg-surface-2 flex-shrink-0" />}
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold text-text text-[15px]">{album.name}</div>
            <div className="truncate text-xs text-text-dim">{(album.artists ?? []).join(', ')}</div>
          </div>
        </div>
      )}
      <div role="menu" aria-label="Rotation" className="py-2">
        <RotationOptions sheet value={value} onPick={onPick} />
      </div>
    </>
  )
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
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const below = !anchor || anchor.bottom + MENU_H < vh
  const style = anchor
    ? {
      // Kept on screen: the Rotation column sits near the right edge.
      left: Math.max(8, Math.min(anchor.left, vw - MENU_W - 8)),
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

/**
 * Pick an album's rotation from anywhere (#348, the long-press menu): a
 * sheet on the phone, a small menu at `anchor` on desktop. `onPick(level)`
 * saves; `onClose` runs once it is gone.
 */
export function RotationChooser({ isMobile, album, anchor, value, onPick, onClose }) {
  const [open, setOpen] = useState(true)
  if (isMobile) {
    return (
      <BottomSheet title="Rotation" open={open} onClose={onClose}>
        <RotationSheetBody album={album} value={value} onPick={level => { onPick(level); setOpen(false) }} />
      </BottomSheet>
    )
  }
  return <RotationPopover anchor={anchor} value={value} onPick={level => { onPick(level); onClose() }} onClose={onClose} />
}
