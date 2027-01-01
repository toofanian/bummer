import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAuth } from './useAuth'

vi.mock('../supabaseClient', () => ({
  default: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } }
      })),
      signOut: vi.fn(),
    },
  },
}))

import supabase from '../supabaseClient'

describe('useAuth', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns null session while loading', () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    const { result } = renderHook(() => useAuth())
    expect(result.current.session).toBeNull()
    expect(result.current.loading).toBe(true)
  })

  it('returns session when user is logged in', async () => {
    const fakeSession = { user: { id: 'user-123' }, access_token: 'tok' }
    supabase.auth.getSession.mockResolvedValue({ data: { session: fakeSession } })
    const { result } = renderHook(() => useAuth())
    await act(async () => {})
    expect(result.current.session).toEqual(fakeSession)
    expect(result.current.loading).toBe(false)
  })

  it('calls supabase.auth.signOut on logout()', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    supabase.auth.signOut.mockResolvedValue({})
    const { result } = renderHook(() => useAuth())
    await act(async () => { await result.current.logout() })
    expect(supabase.auth.signOut).toHaveBeenCalled()
  })

  it('always calls supabase.auth.getSession (no preview bypass)', () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    renderHook(() => useAuth())
    expect(supabase.auth.getSession).toHaveBeenCalled()
    expect(supabase.auth.onAuthStateChange).toHaveBeenCalled()
  })

  it('clears cached library and music-service credentials on logout (#238)', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    supabase.auth.signOut.mockResolvedValue({})
    const userData = {
      bsi_albums_cache: '{"albums":[]}',
      apple_music_user_token: 'amt',
      music_service_type: 'apple_music',
      spotify_access_token: 'sat',
      spotify_expires_at: '1',
      spotify_expires_in: '3600',
      spotify_client_id: 'cid',
      spotify_pkce_verifier: 'v',
    }
    for (const [k, v] of Object.entries(userData)) localStorage.setItem(k, v)
    localStorage.setItem('bummer.collectionsView', 'grid')
    localStorage.setItem('library_view', 'table')

    const { result } = renderHook(() => useAuth())
    await act(async () => { await result.current.logout() })

    for (const k of Object.keys(userData)) expect(localStorage.getItem(k)).toBeNull()
    // Display preferences are not personal data and survive logout.
    expect(localStorage.getItem('bummer.collectionsView')).toBe('grid')
    expect(localStorage.getItem('library_view')).toBe('table')
  })

  it('clears per-user caches added since #238 on logout (#318)', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    supabase.auth.signOut.mockResolvedValue({})
    const userData = {
      bsi_home_cache: '{"userId":"u","data":{}}',
      bsi_sync_fingerprint: '{"u":"f"}',
      spotify_pending_client_id: 'cid',
      bummer_onboarding: '{"step":"connect","clientId":"cid"}',
    }
    for (const [k, v] of Object.entries(userData)) localStorage.setItem(k, v)

    const { result } = renderHook(() => useAuth())
    await act(async () => { await result.current.logout() })

    for (const k of Object.keys(userData)) expect(localStorage.getItem(k)).toBeNull()
  })

  it('clears user data even if signOut fails', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
    supabase.auth.signOut.mockRejectedValue(new Error('offline'))
    localStorage.setItem('bsi_albums_cache', 'x')
    const { result } = renderHook(() => useAuth())
    await act(async () => { await result.current.logout().catch(() => {}) })
    expect(localStorage.getItem('bsi_albums_cache')).toBeNull()
  })

  it('lets apiFetch get a fresh session from Supabase (#327)', async () => {
    const { apiFetch, setSessionRefresher } = await import('../api')
    setSessionRefresher(null)
    const fresh = { access_token: 'fresh', expires_at: Math.floor(Date.now() / 1000) + 3600 }
    supabase.auth.getSession.mockResolvedValue({ data: { session: fresh } })
    renderHook(() => useAuth())
    await act(async () => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    await apiFetch('/x', {}, { access_token: 'stale', expires_at: 1 })
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer fresh')
    vi.unstubAllGlobals()
  })

  describe('stored data belongs to one account (#521)', () => {
    const previous = {
      bsi_albums_cache: '{"albums":[{"service_id":"theirs"}]}',
      bsi_saved_albums: '[{"service_id":"mb:theirs"}]',
      spotify_access_token: 'their-token',
      spotify_client_id: 'their-client',
      bummer_offer_spotify_add: '1',
    }
    const signedIn = id => ({ user: { id }, access_token: 'tok' })

    beforeEach(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries(previous)) localStorage.setItem(k, v)
    })

    it('clears the previous account\'s data when another account signs in', async () => {
      localStorage.setItem('bummer_data_owner', 'alice')
      supabase.auth.getSession.mockResolvedValue({ data: { session: signedIn('bob') } })
      renderHook(() => useAuth())
      await act(async () => {})
      for (const k of Object.keys(previous)) expect(localStorage.getItem(k)).toBeNull()
      expect(localStorage.getItem('bummer_data_owner')).toBe('bob')
    })

    it('clears it before the app can read it', async () => {
      localStorage.setItem('bummer_data_owner', 'alice')
      supabase.auth.getSession.mockResolvedValue({ data: { session: signedIn('bob') } })
      const seen = []
      renderHook(() => {
        const auth = useAuth()
        if (auth.session) seen.push(localStorage.getItem('bsi_albums_cache'))
        return auth
      })
      await act(async () => {})
      expect(seen.length).toBeGreaterThan(0)
      expect(seen.every(v => v === null)).toBe(true)
    })

    it('keeps it for the same account', async () => {
      localStorage.setItem('bummer_data_owner', 'alice')
      supabase.auth.getSession.mockResolvedValue({ data: { session: signedIn('alice') } })
      renderHook(() => useAuth())
      await act(async () => {})
      expect(localStorage.getItem('bsi_albums_cache')).toBe(previous.bsi_albums_cache)
    })

    it('adopts data stored before owners were recorded', async () => {
      supabase.auth.getSession.mockResolvedValue({ data: { session: signedIn('alice') } })
      renderHook(() => useAuth())
      await act(async () => {})
      expect(localStorage.getItem('bsi_albums_cache')).toBe(previous.bsi_albums_cache)
      expect(localStorage.getItem('bummer_data_owner')).toBe('alice')
    })

    it('clears it when the session ends without Log out', async () => {
      localStorage.setItem('bummer_data_owner', 'alice')
      supabase.auth.getSession.mockResolvedValue({ data: { session: signedIn('alice') } })
      let onChange
      supabase.auth.onAuthStateChange.mockImplementation(cb => {
        onChange = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      })
      renderHook(() => useAuth())
      await act(async () => {})
      await act(async () => { onChange('SIGNED_OUT', null) })
      for (const k of Object.keys(previous)) expect(localStorage.getItem(k)).toBeNull()
      expect(localStorage.getItem('bummer_data_owner')).toBeNull()
    })
  })
})
