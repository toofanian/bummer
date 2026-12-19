import { useEffect, useState } from 'react'

// Release notes (#382): one entry per ship to production, written by the
// Release workflow and served by GET /release-notes. Shown in Settings and
// on the landing site's /releases page.

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

const strings = list => (Array.isArray(list) ? list.filter(s => typeof s === 'string' && s) : [])

export async function fetchReleaseNotes({ apiBase = API, fetchFn = (...a) => fetch(...a) } = {}) {
  const res = await fetchFn(`${apiBase.replace(/\/+$/, '')}/release-notes`)
  if (!res?.ok) throw new Error(`release notes: ${res?.status ?? 'no answer'}`)
  const data = await res.json()
  return (Array.isArray(data?.releases) ? data.releases : [])
    .filter(r => r && typeof r.version === 'string')
    .map(r => ({
      version: r.version,
      date: typeof r.date === 'string' ? r.date : null,
      new: strings(r.new),
      improved: strings(r.improved),
      fixed: strings(r.fixed),
    }))
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function formatReleaseDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : DATE.format(d)
}

// { releases: null while loading, [] when none, failed: true on error }.
// Loads once `enabled` turns true (Settings asks only when the sheet opens).
export function useReleaseNotes(enabled = true) {
  const [state, setState] = useState({ releases: null, failed: false })
  const [started, setStarted] = useState(false)
  if (enabled && !started) setStarted(true)
  useEffect(() => {
    if (!started) return undefined
    let live = true
    fetchReleaseNotes()
      .then(releases => { if (live) setState({ releases, failed: false }) })
      .catch(() => { if (live) setState({ releases: [], failed: true }) })
    return () => { live = false }
  }, [started])
  return state
}
