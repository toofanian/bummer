import { useState } from 'react'

// useState backed by localStorage. `valid(stored)` decides whether a stored
// string is usable; values are stored and returned as strings.
export function useStoredState(key, valid, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      if (v != null && valid(v)) return v
    } catch { /* ignore */ }
    return fallback
  })
  function set(next) {
    setValue(next)
    try { localStorage.setItem(key, next) } catch { /* ignore */ }
  }
  return [value, set]
}
