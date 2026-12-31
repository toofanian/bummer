// Library search's "More music" (#551): MusicBrainz first, for everyone.
// With a service connected, its own catalogue is only a fallback, used when
// MusicBrainz is busy, fails, finds nothing, or hasn't answered in SLOW_MS
// (MusicBrainz often answers 503 "busy" for the whole server, several times
// in a row). An answer that's in stays: a later MusicBrainz answer doesn't
// replace a fallback one already shown.
//
// MusicBrainz answers are also kept in localStorage for a day, so a repeated
// search answers at once. Fallback answers are never kept.

import { SupersededError } from './musicbrainz'

export const SLOW_MS = 2500
const TTL_MS = 24 * 60 * 60 * 1000
const MAX_STORED = 150
export const STORE_KEY = 'bummer_search_answers_v1'

const norm = s => String(s ?? '').trim().toLowerCase()

function defaultStorage() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

export function createPrimarySearch({ primary, fallback = null, slowMs = SLOW_MS, storage = defaultStorage(), now = () => Date.now() }) {
  function readAll() {
    try { return JSON.parse(storage?.getItem(STORE_KEY) ?? '{}') ?? {} } catch { return {} }
  }
  function stored(key) {
    const hit = readAll()[key]
    return hit && now() - hit.t < TTL_MS ? hit.items : null
  }
  function store(key, items) {
    if (!storage) return
    try {
      const all = readAll()
      all[key] = { t: now(), items }
      const keys = Object.keys(all).sort((a, b) => all[b].t - all[a].t)
      for (const k of keys.slice(MAX_STORED)) delete all[k]
      storage.setItem(STORE_KEY, JSON.stringify(all))
    } catch { /* full or blocked: just don't keep it */ }
  }

  function find(kind, text) {
    const key = `${kind}:${norm(text)}`
    const hit = stored(key)
    if (hit) return Promise.resolve(hit)
    const backup = fallback?.[kind] ?? null
    return new Promise((resolve, reject) => {
      let done = false
      let mbOut = false // MusicBrainz failed or found nothing
      let mbError = null
      let backupState = 'idle' // idle | asked | failed
      let backupItems = null
      const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v) } }

      function askBackup() {
        if (!backup || backupState !== 'idle') return
        backupState = 'asked'
        Promise.resolve().then(() => backup(text)).then(
          items => {
            backupItems = items ?? []
            if (backupItems.length || mbOut) finish(resolve, backupItems)
          },
          () => {
            backupState = 'failed'
            if (mbOut) (mbError ? finish(reject, mbError) : finish(resolve, []))
          },
        )
      }

      const timer = backup ? setTimeout(askBackup, slowMs) : null

      primary[kind](text).then(
        items => {
          const list = items ?? []
          if (list.length) {
            store(key, list)
            finish(resolve, list)
            return
          }
          mbOut = true
          if (!backup || backupState === 'failed') finish(resolve, list)
          else if (backupItems) finish(resolve, backupItems)
          else askBackup()
        },
        err => {
          if (err instanceof SupersededError) { finish(reject, err); return }
          mbOut = true
          mbError = err
          if (!backup || backupState === 'failed') finish(reject, err)
          else if (backupItems) finish(resolve, backupItems)
          else askBackup()
        },
      )
    })
  }

  return {
    name: null,
    albums: text => find('albums', text),
    artists: text => find('artists', text),
    labels: text => find('labels', text),
  }
}
