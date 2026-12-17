// Home data cache (#232). Home used to show "Loading..." and refetch /home on
// every visit. Now the last response is shown at once and refreshed in the
// background. It is kept in memory for the session and in localStorage for
// the next app open.
//
// "Related" and "Lost" are random picks on the server. Within a session the
// first picks are kept, so they don't reshuffle under the user's finger on
// every visit; they reshuffle on the next app open.

const STORAGE_KEY = 'bsi_home_cache'
const SHUFFLED = ['recommended', 'rediscover']

let memory = null // { userId, data }

export function readHomeCache(userId) {
  if (memory && memory.userId === userId) return memory.data
  if (!userId) return null
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return stored?.userId === userId ? stored.data : null
  } catch {
    return null
  }
}

/** Store a fresh /home response; returns the data to show. */
export function writeHomeCache(userId, fresh) {
  let data = fresh
  if (memory && memory.userId === userId) {
    data = { ...fresh }
    for (const key of SHUFFLED) {
      if (memory.data?.[key]) data[key] = memory.data[key]
    }
  }
  memory = { userId, data }
  if (userId) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, data: fresh }))
    } catch { /* storage full or unavailable */ }
  }
  return data
}

// Test hook: module state outlives a single test.
export function resetHomeCache({ keepStorage = false } = {}) {
  memory = null
  if (!keepStorage) {
    try { localStorage.removeItem(STORAGE_KEY) } catch { /* unavailable */ }
  }
}
