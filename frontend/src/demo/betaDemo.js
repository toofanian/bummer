// The demo on beta (#418): opt-in from the secret menu, on the same origin as
// the real account. The demo never calls the backend or Supabase, so it can't
// change real library data, but it writes to localStorage (fake Spotify
// tokens, album caches, its own state). So entering it puts the real account's
// localStorage aside, and leaving puts exactly that back. If the tab is closed
// mid-demo, the demo flag (sessionStorage) is gone on the next open and boot
// restores the real account before anything reads storage (main.jsx).

import { BETA_DEMO_KEY } from './gate'
import { DEMO_STORAGE_KEY } from './backend'
import { SIMULATE_KEY } from './simulate'

export const REAL_ACCOUNT_STASH_KEY = 'bummer_real_account_stash'

// Big, and refetched on the next open: dropped instead of stashed.
const NOT_STASHED = new Set(['bsi_albums_cache', 'bsi_home_cache', 'bsi_sync_fingerprint', DEMO_STORAGE_KEY, REAL_ACCOUNT_STASH_KEY])
const SESSION_DEMO_KEYS = [BETA_DEMO_KEY, SIMULATE_KEY, 'bummer_demo_onboarding']

function keysOf(storage) {
  const keys = []
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i))
  return keys.filter(k => k != null)
}

// Returns false, changing nothing, when the real account can't be put aside.
export function enterBetaDemo({ local, session }) {
  try {
    if (local.getItem(REAL_ACCOUNT_STASH_KEY) == null) {
      const stash = {}
      for (const k of keysOf(local)) if (!NOT_STASHED.has(k)) stash[k] = local.getItem(k)
      local.setItem(REAL_ACCOUNT_STASH_KEY, JSON.stringify(stash))
    }
    // Each visit starts with fresh demo data.
    local.removeItem(DEMO_STORAGE_KEY)
    session.setItem(BETA_DEMO_KEY, '1')
    return true
  } catch {
    try { session.removeItem(BETA_DEMO_KEY) } catch { /* ignore */ }
    return false
  }
}

// Puts the real account back if it was put aside. Returns whether it did.
export function restoreRealAccount({ local }) {
  let raw
  try { raw = local.getItem(REAL_ACCOUNT_STASH_KEY) } catch { return false }
  if (raw == null) return false
  let stash = null
  try { stash = JSON.parse(raw) } catch { /* damaged: clear everything below */ }
  for (const k of keysOf(local)) local.removeItem(k)
  if (stash && typeof stash === 'object') {
    for (const [k, v] of Object.entries(stash)) {
      try { local.setItem(k, v) } catch { /* storage full: skip */ }
    }
  }
  return true
}

export function exitBetaDemo({ local, session }) {
  for (const k of SESSION_DEMO_KEYS) {
    try { session.removeItem(k) } catch { /* ignore */ }
  }
  restoreRealAccount({ local })
}
