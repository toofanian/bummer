// When the first-time walkthrough (#355) shows by itself: once, right after a
// new user finishes the Spotify setup wizard. The wizard reloads the page when
// it's done, so it leaves a mark here for the next load to pick up.

export const TOUR_PENDING_KEY = 'bummer_tour_pending'

export function markTourPending(storage = globalThis.localStorage) {
  try { storage?.setItem(TOUR_PENDING_KEY, '1') } catch { /* storage blocked: no tour */ }
}

export function tourPending(storage = globalThis.localStorage) {
  try { return storage?.getItem(TOUR_PENDING_KEY) === '1' } catch { return false }
}

export function clearTourPending(storage = globalThis.localStorage) {
  try { storage?.removeItem(TOUR_PENDING_KEY) } catch { /* ignore */ }
}

// `?tour=1` opens it too, so a preview link can go straight to it.
export function tourRequestedInUrl(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).get('tour') === '1'
}
