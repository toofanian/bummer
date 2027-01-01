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
  // "Add your saved albums to Spotify?" still to ask, after connecting.
  'bummer_offer_spotify_add',
  // Whose data the keys above are (#521).
  'bummer_data_owner',
]

const OWNER_KEY = 'bummer_data_owner'

// The keys above aren't per account, and a session can end without Log out
// (Supabase drops one it can't refresh). So the data is tagged with its
// account: another account signing in, or the session ending, clears it
// before the app reads it (#521). Data from before the tag is adopted.
export function claimUserData(userId, storage = globalThis.localStorage) {
  try {
    const owner = storage?.getItem(OWNER_KEY)
    if (owner && owner !== userId) clearUserData(storage)
    if (userId) storage?.setItem(OWNER_KEY, userId)
    else clearUserData(storage)
  } catch { /* storage unavailable */ }
}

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
      if (session?.user?.id) claimUserData(session.user.id)
      setSession(session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (session?.user?.id) claimUserData(session.user.id)
        else if (event === 'SIGNED_OUT') claimUserData(null)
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
