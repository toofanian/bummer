import { useEffect, useRef } from 'react'

const LONG_PRESS_MS = 500
// Finger travel (px) that counts as a scroll rather than a press.
const MOVE_TOLERANCE_PX = 10

/**
 * Long-press (touch) and right-click (desktop) on an album tile open its
 * details. A plain tap keeps doing whatever the tile's onClick does (play).
 * Spread the returned props onto the tile. Returns {} when onShowDetails
 * is null, so tiles without a details handler behave as before.
 */
export function useAlbumDetailsGesture(onShowDetails) {
  const timer = useRef(null)
  const start = useRef(null)
  // Set once a long-press fired, so the click that follows the release
  // (and Android's own long-press contextmenu) don't also act.
  const fired = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  if (!onShowDetails) return {}

  function cancel() {
    clearTimeout(timer.current)
    timer.current = null
  }

  return {
    onPointerDown(e) {
      if (e.button != null && e.button !== 0) return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      cancel()
      timer.current = setTimeout(() => {
        timer.current = null
        fired.current = true
        onShowDetails()
      }, LONG_PRESS_MS)
    },
    onPointerMove(e) {
      if (!timer.current || !start.current) return
      const dx = Math.abs(e.clientX - start.current.x)
      const dy = Math.abs(e.clientY - start.current.y)
      if (dx > MOVE_TOLERANCE_PX || dy > MOVE_TOLERANCE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(e) {
      e.preventDefault()
      if (fired.current) return
      cancel()
      onShowDetails()
    },
    onClickCapture(e) {
      if (!fired.current) return
      fired.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
