// When the first-time walkthrough (#355) shows by itself: once for anyone who
// hasn't seen it on this device (#391), and right after a new user finishes
// the Spotify setup wizard. The wizard reloads the page when it's done, so it
// leaves a mark here for the next load to pick up.

export const TOUR_PENDING_KEY = 'bummer_tour_pending'

export function markTourPending(storage = globalThis.localStorage) {
  try { storage?.setItem(TOUR_PENDING_KEY, '1') } catch { /* storage blocked: no tour */ }
}

export function tourPending(storage = globalThis.localStorage) {
  return pendingTour(storage) !== null
}

// Which tour is due: 'all', 'playback' (only the Playback step) or null.
export function pendingTour(storage = globalThis.localStorage) {
  let value = null
  try { value = storage?.getItem(TOUR_PENDING_KEY) ?? null } catch { return null }
  if (value === '1') return 'all'
  if (value === 'playback') return 'playback'
  return null
}

// After connecting a streaming service (#397): the whole tour for someone
// new; someone who took it without a service gets only the Playback step,
// which is the part that changed.
export function markTourAfterConnect(storage = globalThis.localStorage) {
  if (!tourSeen(storage)) return markTourPending(storage)
  try { storage?.setItem(TOUR_PENDING_KEY, 'playback') } catch { /* storage blocked: no tour */ }
}

export function clearTourPending(storage = globalThis.localStorage) {
  try { storage?.removeItem(TOUR_PENDING_KEY) } catch { /* ignore */ }
}

// Set when the tour is finished or skipped. Kept on sign-out (not in
// USER_DATA_KEYS), so signing back in doesn't show it again.
export const TOUR_SEEN_KEY = 'bummer_tour_seen'

export function markTourSeen(storage = globalThis.localStorage) {
  try { storage?.setItem(TOUR_SEEN_KEY, '1') } catch { /* ignore */ }
}

export function tourSeen(storage = globalThis.localStorage) {
  // Storage blocked: count it as seen rather than show it on every open.
  try { return storage ? storage.getItem(TOUR_SEEN_KEY) === '1' : true } catch { return true }
}

// `?tour=1` opens it too, so a preview link can go straight to it.
export function tourRequestedInUrl(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).get('tour') === '1'
}
