// A localStorage write that waits until the browser is idle (#496). Turning
// the whole library into JSON and storing it takes long enough on a phone
// with a big library to freeze scrolling, so it isn't done in the middle of
// a tap. Writes made before then collapse into one, with the latest value;
// `make` is called only when the write happens. Call flush() when the page
// is hidden or closed, so nothing pending is lost.

function whenIdle(fn) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: 2000 })
    return () => window.cancelIdleCallback?.(id)
  }
  // Safari has no requestIdleCallback.
  const id = setTimeout(fn, 500)
  return () => clearTimeout(id)
}

export function createIdleWriter(key, { idle = whenIdle } = {}) {
  let pending = null
  let cancel = null

  function flush() {
    cancel?.()
    cancel = null
    if (!pending) return
    const make = pending
    pending = null
    try {
      localStorage.setItem(key, JSON.stringify(make()))
    } catch { /* storage full or unavailable */ }
  }

  function write(make) {
    pending = make
    if (!cancel) cancel = idle(flush)
  }

  // Drop a pending write (signed out: the data is no longer wanted).
  function cancelPending() {
    cancel?.()
    cancel = null
    pending = null
  }

  return { write, flush, cancel: cancelPending }
}
