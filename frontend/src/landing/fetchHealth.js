// GET /public/health (#508): the public totals, no sign-in.
const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

export async function fetchHealth(days, { apiBase = API, fetchFn = (...a) => fetch(...a) } = {}) {
  const res = await fetchFn(`${apiBase.replace(/\/+$/, '')}/public/health?days=${days}`)
  if (!res?.ok) throw new Error(`health: ${res?.status ?? 'no answer'}`)
  return res.json()
}
