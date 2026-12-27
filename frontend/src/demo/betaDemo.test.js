import { describe, it, expect } from 'vitest'
import { enterBetaDemo, exitBetaDemo, restoreRealAccount, REAL_ACCOUNT_STASH_KEY } from './betaDemo'
import { BETA_DEMO_KEY } from './gate'
import { DEMO_STORAGE_KEY } from './backend'
import { SIMULATE_KEY } from './simulate'

// A Storage look-alike with key()/length, like window.localStorage.
function memoryStorage(initial = {}, { quota = Infinity } = {}) {
  const m = new Map(Object.entries(initial))
  return {
    get length() { return m.size },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > quota) throw new Error('QuotaExceededError')
      m.set(k, String(v))
    },
    removeItem: k => { m.delete(k) },
    dump: () => Object.fromEntries(m),
  }
}

const realAccount = {
  'sb-abc-auth-token': '{"access_token":"real"}',
  spotify_client_id: 'real-client-id',
  spotify_access_token: 'real-spotify-token',
  spotify_expires_at: '1999',
  album_sort_key: 'artist',
  bummer_tour_seen: '1',
  bsi_albums_cache: '[{"id":"real album"}]',
  bsi_home_cache: '{}',
  bsi_sync_fingerprint: 'abc',
}

describe('beta demo: the real account is put aside and restored (#418)', () => {
  it('entering stashes the real account and turns the demo on for the tab', () => {
    const local = memoryStorage(realAccount)
    const session = memoryStorage()
    expect(enterBetaDemo({ local, session })).toBe(true)
    expect(session.getItem(BETA_DEMO_KEY)).toBe('1')
    const stash = JSON.parse(local.getItem(REAL_ACCOUNT_STASH_KEY))
    expect(stash.spotify_access_token).toBe('real-spotify-token')
    expect(stash['sb-abc-auth-token']).toBe('{"access_token":"real"}')
    // Album caches are big and refetched on open: not stashed.
    expect(stash.bsi_albums_cache).toBeUndefined()
  })

  it('leaving puts back exactly the real account, with no demo data or caches left', () => {
    const local = memoryStorage(realAccount)
    const session = memoryStorage()
    enterBetaDemo({ local, session })
    // What the demo writes while it runs.
    local.setItem('spotify_client_id', 'demo-client-id')
    local.setItem('spotify_access_token', 'demo-spotify-access-token')
    local.setItem('bsi_albums_cache', '[{"id":"demo album"}]')
    local.setItem(DEMO_STORAGE_KEY, '{"albums":[]}')
    local.setItem('album_sort_key', 'title')
    local.removeItem('bummer_tour_seen')
    session.setItem(SIMULATE_KEY, 'offline')
    session.setItem('bummer_demo_onboarding', '1')

    exitBetaDemo({ local, session })

    const { bsi_albums_cache: _a, bsi_home_cache: _h, bsi_sync_fingerprint: _f, ...kept } = realAccount
    expect(local.dump()).toEqual(kept)
    expect(session.getItem(BETA_DEMO_KEY)).toBeNull()
    expect(session.getItem(SIMULATE_KEY)).toBeNull()
    expect(session.getItem('bummer_demo_onboarding')).toBeNull()
  })

  it('restores on the next open when the tab was closed mid-demo', () => {
    const local = memoryStorage(realAccount)
    enterBetaDemo({ local, session: memoryStorage() })
    local.setItem('spotify_access_token', 'demo-spotify-access-token')
    // New tab: sessionStorage is empty, so the demo is off; boot restores.
    expect(restoreRealAccount({ local, session: memoryStorage() })).toBe(true)
    expect(local.getItem('spotify_access_token')).toBe('real-spotify-token')
    expect(local.getItem(REAL_ACCOUNT_STASH_KEY)).toBeNull()
  })

  it('does nothing when there is no stash', () => {
    const local = memoryStorage(realAccount)
    expect(restoreRealAccount({ local, session: memoryStorage() })).toBe(false)
    expect(local.dump()).toEqual(realAccount)
  })

  it('keeps the first stash if entering again somehow happens before a restore', () => {
    const local = memoryStorage(realAccount)
    enterBetaDemo({ local, session: memoryStorage() })
    local.setItem('spotify_access_token', 'demo-spotify-access-token')
    enterBetaDemo({ local, session: memoryStorage() })
    expect(JSON.parse(local.getItem(REAL_ACCOUNT_STASH_KEY)).spotify_access_token).toBe('real-spotify-token')
  })

  it('refuses to start the demo when the stash cannot be saved', () => {
    const local = memoryStorage(realAccount, { quota: 20 })
    const session = memoryStorage()
    expect(enterBetaDemo({ local, session })).toBe(false)
    expect(session.getItem(BETA_DEMO_KEY)).toBeNull()
    expect(local.dump()).toEqual(realAccount)
  })

  it('a damaged stash clears local storage rather than keep demo tokens', () => {
    const local = memoryStorage({ spotify_access_token: 'demo-spotify-access-token', [REAL_ACCOUNT_STASH_KEY]: '{oops' })
    expect(restoreRealAccount({ local, session: memoryStorage() })).toBe(true)
    expect(local.dump()).toEqual({})
  })
})
