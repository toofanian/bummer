import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { lightHaptic } from '../lib/haptic'

const DELAY = 450
// A finger drifts a little while held; more than this is a scroll or a swipe.
const TOLERANCE = 10

/**
 * Long press for touch (#348): hold a finger still for about half a second
 * and `onLongPress(element, target)` runs (the element the handlers are on,
 * and the one under the finger, so one list can serve all its rows), with a light haptic tick. A move, a lift
 * or the browser taking the touch for a scroll cancels it, and the click
 * that ends a long press is swallowed so the element's own tap action does
 * not also run. A mouse right click (contextmenu) opens it too, in place of
 * the browser's menu. Spread the returned handlers on the element; without
 * a callback there are none.
 */
export function useLongPress(onLongPress) {
  const pending = useRef(null) // { timer, x, y }
  const fired = useRef(false)
  const callback = useRef(onLongPress)
  useLayoutEffect(() => { callback.current = onLongPress })

  useEffect(() => () => clearTimeout(pending.current?.timer), [])

  const enabled = !!onLongPress
  return useMemo(() => {
    if (!enabled) return {}
    const cancel = () => {
      clearTimeout(pending.current?.timer)
      pending.current = null
    }
    const fire = (el, target) => {
      cancel()
      fired.current = true
      lightHaptic()
      callback.current?.(el, target)
    }
    return {
      onPointerDown(e) {
        fired.current = false
        cancel()
        if (e.pointerType === 'mouse' || e.button !== 0) return
        const el = e.currentTarget
        const target = e.target
        pending.current = { x: e.clientX, y: e.clientY, timer: setTimeout(() => fire(el, target), DELAY) }
      },
      onPointerMove(e) {
        const p = pending.current
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > TOLERANCE) cancel()
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu(e) {
        e.preventDefault()
        // Android sends contextmenu for a long touch too: open only once.
        if (fired.current && !pending.current) return
        fire(e.currentTarget, e.target)
      },
      onClickCapture(e) {
        if (!fired.current) return
        fired.current = false
        e.preventDefault()
        e.stopPropagation()
      },
    }
  }, [enabled])
}
