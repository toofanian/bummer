// App tests that hand-write fetch mocks describe the backend route by route
// (/library/albums, /collections, /folders, ...). Since #317 the app loads all
// of those in one GET /startup. withStartup(impl) answers /startup from the
// mock's own answers for those routes, the way the server builds it: a part
// whose route fails, or answers something unreadable, comes back null.
//
//   global.fetch = mockFetchImpl((url, options) => { ...route by route... })

import { vi } from 'vitest'

// label_logos (cached label logos, #425) has no GET route of its own, so it
// is left out: the app then asks POST /library/label-logos for every label.
const PARTS = [
  ['library', '/library/albums', b => b],
  ['collections', '/collections', b => b],
  ['album_index', '/collections/album-index', b => b?.collections],
  ['collection_folders', '/collection-folders', b => b],
  ['folders', '/folders', b => b],
  ['label_aliases', '/labels/aliases', b => b?.aliases],
  ['listen_counts', '/library/listen-counts', b => b?.counts],
]

// A route that throws (the network failing) is a /startup that throws when
// it's the library, and a null part otherwise.
async function part(impl, base, path, pick, { rethrow = false } = {}) {
  let res
  try {
    res = await impl(`${base}${path}`, {})
  } catch (err) {
    if (rethrow) throw err
    return null
  }
  if (!res?.ok) return null
  try {
    return pick(await res.json()) ?? null
  } catch {
    return null
  }
}

export function withStartup(impl) {
  return (url, options = {}) => {
    const href = String(url)
    const method = (options.method ?? 'GET').toUpperCase()
    const at = href.indexOf('/startup')
    if (method !== 'GET' || at === -1 || href.slice(at).split('?')[0] !== '/startup') return impl(url, options)
    const base = href.slice(0, at)
    return (async () => {
      const body = {}
      await Promise.all(PARTS.map(async ([key, path, pick]) => {
        body[key] = await part(impl, base, path, pick, { rethrow: key === 'library' })
      }))
      return {
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
        clone() { return this },
      }
    })()
  }
}

export const mockFetchImpl = impl => vi.fn().mockImplementation(withStartup(impl))
