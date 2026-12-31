import { useEffect, useState } from 'react'

// Release notes (#382): one entry per ship to production, written by the
// Release workflow and served by GET /release-notes. Shown in Settings and
// on the landing site's /releases page.

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

const majorOf = version => {
  const m = /^v?(\d+)\./.exec(version)
  return m ? Number(m[1]) : null
}

// Every release of the newest major version is shown open; each older major
// version folds into one group (v1.x, v0.x) that opens on tap. A version it
// can't read stays with the release before it.
export function groupByMajor(releases) {
  const current = []
  const older = []
  let top
  let group = null
  for (const r of releases) {
    const major = majorOf(r.version)
    if (top === undefined) top = major
    if (major === null || major === top || (group && major === group.major)) {
      ;(group ? group.releases : current).push(r)
    } else {
      group = { major, releases: [r] }
      older.push(group)
    }
  }
  return { current, older }
}

export const releaseCount = n => `${n} release${n === 1 ? '' : 's'}`

const strings = list => (Array.isArray(list) ? list.filter(s => typeof s === 'string' && s) : [])

export async function fetchReleaseNotes({ apiBase = API, fetchFn = (...a) => fetch(...a) } = {}) {
  const res = await fetchFn(`${apiBase.replace(/\/+$/, '')}/release-notes`)
  if (!res?.ok) throw new Error(`release notes: ${res?.status ?? 'no answer'}`)
  const data = await res.json()
  const releases = (Array.isArray(data?.releases) ? data.releases : [])
    .filter(r => r && typeof r.version === 'string')
    .map(r => ({
      version: r.version,
      date: typeof r.date === 'string' ? r.date : null,
      new: strings(r.new),
      improved: strings(r.improved),
      fixed: strings(r.fixed),
    }))
  // What's coming (open GitHub milestones), shown above the releases.
  const roadmap = (Array.isArray(data?.roadmap) ? data.roadmap : [])
    .filter(m => m && typeof m.title === 'string' && m.title)
    .map(m => ({ label: typeof m.label === 'string' ? m.label : null, title: m.title, items: strings(m.items) }))
  // What's on beta but not yet released (#458): null when beta matches production.
  const b = data?.beta
  const beta = b && typeof b === 'object'
    ? { date: typeof b.date === 'string' ? b.date : null, new: strings(b.new), improved: strings(b.improved), fixed: strings(b.fixed) }
    : null
  const hasBeta = beta && (beta.new.length || beta.improved.length || beta.fixed.length)
  return { releases, roadmap, beta: hasBeta ? beta : null }
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function formatReleaseDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : DATE.format(d)
}

// { releases: null while loading, [] when none, roadmap, beta, failed: true on error }.
// Loads once `enabled` turns true (Settings asks only when the sheet opens).
export function useReleaseNotes(enabled = true) {
  const [state, setState] = useState({ releases: null, roadmap: [], beta: null, failed: false })
  const [started, setStarted] = useState(false)
  if (enabled && !started) setStarted(true)
  useEffect(() => {
    if (!started) return undefined
    let live = true
    fetchReleaseNotes()
      .then(({ releases, roadmap, beta }) => { if (live) setState({ releases, roadmap, beta, failed: false }) })
      .catch(() => { if (live) setState({ releases: [], roadmap: [], beta: null, failed: true }) })
    return () => { live = false }
  }, [started])
  return state
}
