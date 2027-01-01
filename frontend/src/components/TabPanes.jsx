import { Component, useState, useEffect } from 'react'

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
export function TabStack({ className = '', ref, paged = false, style, testId, children }) {
  // paged (#326): the panes sit side by side in a sideways scroller that
  // snaps one pane at a time, so swiping between tabs is the phone's own
  // scrolling (finger tracking, momentum, settling). See useScrollPager.
  const layout = paged
    ? 'flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain'
    : 'grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]'
  return (
    <div ref={ref} className={`${layout} min-h-0 min-w-0 ${className}`} style={style} data-testid={testId}>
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

// Run fn once the browser is idle (or after a second without
// requestIdleCallback, as in Safari). Returns a cancel function.
function whenIdle(fn) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: 2000 })
    return () => window.cancelIdleCallback?.(id)
  }
  const id = setTimeout(fn, 1000)
  return () => clearTimeout(id)
}

// A screen built ahead (never opened yet) that crashes is dropped quietly and
// built afresh when its tab opens, as it was before panes were built ahead.
// A crash in an opened pane goes on to the app's ErrorBoundary as usual.
class AheadBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    if (!this.props.ahead) return
    console.error('Tab built ahead crashed; it will be built again when opened:', error)
    this.props.onAheadCrash()
  }

  render() {
    if (this.state.error) {
      if (!this.props.ahead) throw this.state.error
      return null
    }
    return this.props.children
  }
}

/**
 * One tab's screen. Built when its tab first opens, or before that, hidden,
 * once the app is idle (preload), so even the first open of a tab shows a
 * finished screen: its code, data and covers are already there. After that
 * an inactive pane is transparent and inert (no taps, focus or screen
 * reader) but still in the page.
 */
export function TabPane({ active, preload = true, eager = false, tabId, paged = false, className = '', testId, children }) {
  // eager: built with the stack, hidden, so it starts its work at once.
  const [opened, setOpened] = useState(active || eager)
  // Built ahead and not opened since; false once the tab has been open.
  const [ahead, setAhead] = useState(eager && !active)
  const [aheadFailed, setAheadFailed] = useState(false)
  if (active && !opened) setOpened(true)
  if (active && ahead) setAhead(false)
  useEffect(() => {
    if (!preload || opened || aheadFailed) return
    return whenIdle(() => {
      setAhead(true)
      setOpened(true)
    })
  }, [preload, opened, aheadFailed])
  // In a paged stack every pane keeps its slot, so one not built yet stands
  // in as an empty page; the others are visible beside the open one while
  // a swipe is under way, so they are not faded out.
  const slot = paged ? 'w-full flex-shrink-0 snap-start snap-always' : '[grid-area:1/1]'
  if (!opened && !active) return paged ? <div className={slot} data-tab={tabId} data-testid={testId} aria-hidden="true" /> : null
  return (
    <div
      className={`${slot} min-h-0 min-w-0 ${active ? '' : paged ? 'pointer-events-none' : HIDDEN} ${className}`}
      inert={!active}
      aria-hidden={active ? undefined : 'true'}
      data-tab={tabId}
      data-testid={testId}
    >
      <AheadBoundary
        ahead={ahead && !active}
        onAheadCrash={() => {
          setAheadFailed(true)
          setAhead(false)
          setOpened(false)
        }}
      >
        {children}
      </AheadBoundary>
    </div>
  )
}
