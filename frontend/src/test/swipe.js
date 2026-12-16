import { fireEvent } from '@testing-library/react'

// A horizontal one-finger swipe on el (#326): negative dx = swipe left.
export function swipeHorizontally(el, dx, { x = 200, y = 300 } = {}) {
  fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: y }] })
  const steps = 5
  for (let i = 1; i <= steps; i++) {
    fireEvent.touchMove(el, { touches: [{ clientX: x + (dx * i) / steps, clientY: y }] })
  }
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: x + dx, clientY: y }], touches: [] })
}
