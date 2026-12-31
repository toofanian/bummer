// Library search's "More music" (#551): MusicBrainz for everyone, with or
// without a music service connected. MusicBrainz answers are also kept in
// localStorage for a day, so a repeated search answers at once. Nothing else
// is searched: no service's own catalogue, even when MusicBrainz is busy.

export const STORE_KEY = 'bummer_search_answers_v1'
const TTL_MS = 24 * 60 * 60 * 1000
const MAX_STORED = 150

const norm = s => String(s ?? '').trim().toLowerCase()

function defaultStorage() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

export function createPrimarySearch({ primary, storage = defaultStorage(), now = () => Date.now() }) {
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

  async function find(kind, text) {
    const key = `${kind}:${norm(text)}`
    const hit = stored(key)
    if (hit) return hit
    const items = (await primary[kind](text)) ?? []
    if (items.length) store(key, items)
    return items
  }

  return {
    name: null,
    albums: text => find('albums', text),
    artists: text => find('artists', text),
    labels: text => find('labels', text),
  }
}
