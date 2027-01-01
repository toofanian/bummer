import { useState, useEffect } from 'react'
import supabase from '../supabaseClient'
import { setSessionRefresher } from '../api'

// Per-user data kept in localStorage. Cleared on logout so the next person on
// a shared device doesn't see this user's library or reuse their tokens.
// Display preferences (view modes, sorts) are kept.
export const USER_DATA_KEYS = [
  'bsi_albums_cache',
  'apple_music_user_token',
  'music_service_type',
  'spotify_access_token',
  'spotify_expires_at',
  'spotify_expires_in',
  'spotify_client_id',
  'spotify_pkce_verifier',
  'spotify_oauth_state',
  'spotify_pending_client_id',
  'bsi_home_cache',
  'bsi_sync_fingerprint',
  'bsi_saved_albums',
  // Onboarding wizard step and Client ID; not keyed by user (#318).
  'bummer_onboarding',
  // First-time walkthrough still to show (#355).
  'bummer_tour_pending',
  // Library search answers kept for a day (#551): they show what was searched.
  'bummer_search_answers_v1',
]

export function clearUserData(storage = globalThis.localStorage) {
  for (const key of USER_DATA_KEYS) {
    try { storage?.removeItem(key) } catch { /* storage unavailable */ }
  }
}

export function useAuth() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // apiFetch asks for a fresh session when the one it was handed has
    // expired (#327). getSession refreshes an expired session first.
    setSessionRefresher(() => supabase.auth.getSession().then(({ data }) => data?.session ?? null))

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session)
        setLoading(false)
      }
    )

    return () => subscription.unsubscribe()
  }, [])

  async function logout() {
    try {
      await supabase.auth.signOut()
    } finally {
      clearUserData()
    }
  }

  return { session, loading, logout }
}
