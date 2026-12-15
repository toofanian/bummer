import { useState } from 'react'

// Tab screens that stay mounted (#295). Switching tabs used to unmount the
// old screen and build the new one from scratch, which flashed on the phone:
// a "Loading..." line while it fetched again, covers repainting blank until
// they decoded, and the scroll position and sub-tab reset. Now a screen is
// built the first time its tab opens and after that only hidden, so going
// back to it is instant and it looks exactly as it was left.

/**
 * Holds the panes. Every pane sits in the same grid cell, so a hidden one
 * keeps its size (and its scroll position and virtual-list rows) and
 * nothing has to be measured again when it is shown.
 */
export function TabStack({ className = '', children }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] min-h-0 min-w-0 ${className}`}>
      {children}
    </div>
  )
}

// Hidden with opacity on the pane itself, not visibility: visibility is
// inherited and animatable, so anything inside with a transition on it (tab
// buttons and covers use transition-all) would fade with it and leave a
// blank or doubled frame on every switch. inert keeps taps, focus and screen
// readers away from a hidden pane.
const HIDDEN = 'opacity-0 pointer-events-none'

/**
 * One tab's screen. Not mounted until the tab is first opened; after that
 * an inactive pane is transparent and inert (no taps, focus or screen reader)
 * but still in the page.
 */
export function TabPane({ active, className = '', children }) {
  const [opened, setOpened] = useState(active)
  if (active && !opened) setOpened(true)
  if (!opened && !active) return null
  return (
    <div
      className={`[grid-area:1/1] min-h-0 min-w-0 ${active ? '' : HIDDEN} ${className}`}
      inert={!active}
      aria-hidden={active ? undefined : 'true'}
    >
      {children}
    </div>
  )
}
