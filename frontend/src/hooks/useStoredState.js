import { useCallback, useState } from 'react'

// useState backed by localStorage. `valid(stored)` decides whether a stored
// string is usable; values are stored and returned as strings. The setter
// keeps its identity across renders, like useState's.
export function useStoredState(key, valid, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      if (v != null && valid(v)) return v
    } catch { /* ignore */ }
    return fallback
  })
  const set = useCallback((next) => {
    setValue(next)
    try { localStorage.setItem(key, next) } catch { /* ignore */ }
  }, [key])
  return [value, set]
}
