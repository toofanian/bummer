// MusicBrainz catalogue client (#397 spec section 2).
//
// Called from the browser, never from our backend: MusicBrainz allows about
// one request a second per IP, and Vercel's shared IPs get refused (PR #278
// only got 9 label lookups through). From the browser each person uses their
// own IP and their own budget. ws/2 answers with Access-Control-Allow-Origin: *.
//
// One queue for every call: one request in flight, at least MIN_GAP_MS apart.
// A search still waiting when a newer search of the same kind comes in is
// dropped (SupersededError). MusicBrainz sheds load with 503 "busy" (often
// several in a row, #549), so a 503 is retried with growing waits (at least
// its Retry-After) for about 25 s before giving up with CatalogBusyError. Answers are cached for the session; album lookups also
// in localStorage for 30 days.
//
// Albums come back in Bummer's own album shape (see demo/seed.js addAlbum)
// with service_id `mb:<release-group MBID>`, so grids and pages need no
// special case.

export const MB_BASE = 'https://musicbrainz.org/ws/2'
export const COVER_BASE = 'https://coverartarchive.org/release-group'
export const MIN_GAP_MS = 1100
// Browse page size: MusicBrainz's largest.
const PAGE = 100
const nextOffset = (offset, got, count) => (got > 0 && Number.isFinite(count) && offset + got < count ? offset + got : null)

export const BACKOFF_MS = [1000, 2000, 2000, 3000, 3000, 4000, 5000, 5000]
export const ALBUM_TTL_MS = 30 * 24 * 3600 * 1000
export const SEARCH_LIMIT = 25
const STORAGE_PREFIX = 'bummer_mb_album_v1_'

export class CatalogBusyError extends Error {
  constructor() {
    super('MusicBrainz is busy')
    this.name = 'CatalogBusyError'
  }
}

export class SupersededError extends Error {
  constructor() {
    super('A newer search replaced this one')
    this.name = 'SupersededError'
  }
}

// --- Album keys -------------------------------------------------------------

export const mbKey = mbid => `mb:${mbid}`
export const isMbKey = key => typeof key === 'string' && key.startsWith('mb:')
export const mbidFromKey = key => (isMbKey(key) ? key.slice(3) : null)

export const coverUrl = (mbid, size = 500) => `${COVER_BASE}/${mbid}/front-${size}`

// --- Mapping ----------------------------------------------------------------

function datePrecision(date) {
  if (!date) return null
  return ['year', 'month', 'day'][date.split('-').length - 1] || null
}

function creditArtists(credit) {
  return (credit || []).map(c => ({ id: mbKey(c.artist?.id), name: c.name || c.artist?.name || '' }))
}

export function albumFromReleaseGroup(rg, { label = null, totalTracks = null } = {}) {
  const date = rg['first-release-date'] || ''
  const genres = [...(rg.genres || [])].sort((a, b) => (b.count || 0) - (a.count || 0)).map(g => g.name)
  return {
    service_id: mbKey(rg.id),
    name: rg.title || '',
    artists: creditArtists(rg['artist-credit']),
    release_date: date,
    release_date_precision: datePrecision(date),
    total_tracks: totalTracks,
    image_url: coverUrl(rg.id),
    album_type: (rg['primary-type'] || 'album').toLowerCase(),
    label,
    genres,
    source: 'musicbrainz',
  }
}

// The release that stands for the album: the earliest dated official one.
// (Release-group lookups don't say which format a release is, so format
// can't break ties.)
export function pickRelease(releases) {
  if (!releases?.length) return null
  const official = releases.filter(r => r.status === 'Official')
  const pool = official.length ? official : releases
  const dated = pool.filter(r => r.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return dated[0] || pool[0]
}

export function tracksFromRelease(release, albumArtists = []) {
  const out = []
  for (const medium of release?.media || []) {
    for (const t of medium.tracks || []) {
      const credit = t['artist-credit'] || t.recording?.['artist-credit']
      out.push({
        service_id: mbKey(t.id),
        track_number: t.position,
        disc_number: medium.position || 1,
        name: t.title || t.recording?.title || '',
        duration_ms: t.length ?? null,
        artists: credit?.length ? credit.map(c => c.name) : albumArtists,
      })
    }
  }
  return out
}

const LINK_SERVICES = [
  ['open.spotify.com', 'spotify'],
  ['music.apple.com', 'apple_music'],
  ['itunes.apple.com', 'apple_music'],
  ['bandcamp.com', 'bandcamp'],
  ['music.youtube.com', 'youtube_music'],
  ['youtube.com', 'youtube'],
  ['tidal.com', 'tidal'],
  ['deezer.com', 'deezer'],
]

// The Spotify album id in an album's links, or null.
export function spotifyIdFromLinks(links) {
  const url = (links || []).find(l => l.service === 'spotify')?.url
  return url?.match(/open\.spotify\.com\/album\/([A-Za-z0-9]{22})/)?.[1] ?? null
}

function linksFromRelations(relations) {
  const out = []
  for (const r of relations || []) {
    const url = r.url?.resource
    if (!url || !/streaming|purchase for download/.test(r.type || '')) continue
    let host = ''
    try { host = new URL(url).hostname } catch { continue }
    const hit = LINK_SERVICES.find(([h]) => host === h || host.endsWith('.' + h))
    if (hit && !out.some(l => l.service === hit[1])) out.push({ service: hit[1], url })
  }
  return out
}

// Lucene special characters in typed text.
function escapeLucene(text) {
  return text.replace(/([+\-!(){}[\]^"~*?:\\/&|])/g, '\\$1')
}

// --- Client -----------------------------------------------------------------

export function createMusicBrainz({
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  storage = defaultStorage(),
  minGapMs = MIN_GAP_MS,
  backoffMs = BACKOFF_MS,
} = {}) {
  const cache = new Map()
  const latest = new Map() // search kind -> newest token
  let tail = Promise.resolve()
  let last = -Infinity
  let tokens = 0

  async function spacedFetch(url) {
    const wait = last + minGapMs - now()
    if (wait > 0) await sleep(wait)
    last = now()
    return fetchImpl(url, { headers: { Accept: 'application/json' } })
  }

  async function run(url) {
    for (let attempt = 0; ; attempt++) {
      const res = await spacedFetch(url)
      if (res.status === 503) {
        if (attempt >= backoffMs.length) throw new CatalogBusyError()
        const retryAfter = Number(res.headers?.get?.('retry-after')) * 1000 || 0
        await sleep(Math.max(backoffMs[attempt], retryAfter))
        continue
      }
      if (!res.ok) throw new Error(`MusicBrainz answered ${res.status}`)
      return res.json()
    }
  }

  // kind: searches of one kind replace each other while waiting.
  function get(path, params, { kind = null } = {}) {
    const url = new URL(`${MB_BASE}/${path}`)
    for (const [k, v] of Object.entries({ ...params, fmt: 'json' })) url.searchParams.set(k, v)
    const href = url.href
    if (cache.has(href)) return cache.get(href)
    const token = ++tokens
    if (kind) latest.set(kind, token)
    const job = tail.then(() => {
      if (kind && latest.get(kind) !== token) throw new SupersededError()
      return run(href)
    })
    tail = job.catch(() => {})
    const cached = job.catch(err => { cache.delete(href); throw err })
    cache.set(href, cached)
    return cached
  }

  async function search(entity, text, extra = '') {
    const q = (text || '').trim()
    if (q.length < 2) return null
    const query = `${escapeLucene(q)}${extra}`
    return get(entity, { query, limit: SEARCH_LIMIT }, { kind: `search:${entity}` })
  }

  function readStored(mbid) {
    try {
      const raw = storage?.getItem(STORAGE_PREFIX + mbid)
      if (!raw) return null
      const { at, value } = JSON.parse(raw)
      return now() - at < ALBUM_TTL_MS ? value : null
    } catch { return null }
  }

  function writeStored(mbid, value) {
    try { storage?.setItem(STORAGE_PREFIX + mbid, JSON.stringify({ at: now(), value })) } catch { /* full or blocked */ }
  }

  return {
    async searchAlbums(text) {
      const data = await search('release-group', text, ' AND (primarytype:album OR primarytype:ep)')
      return (data?.['release-groups'] || []).map(rg => albumFromReleaseGroup(rg))
    },

    async searchArtists(text) {
      const data = await search('artist', text)
      return (data?.artists || []).map(a => ({ id: mbKey(a.id), name: a.name, disambiguation: a.disambiguation || '' }))
    },

    async searchLabels(text) {
      const data = await search('label', text)
      return (data?.labels || []).map(l => ({ id: mbKey(l.id), name: l.name, disambiguation: l.disambiguation || '' }))
    },

    // Browses come a page of PAGE at a time (#562); next is the offset of
    // the following page, or null when there is none.
    async getArtistAlbums(mbid, { offset = 0 } = {}) {
      const data = await get('release-group', { artist: mbid, type: 'album|ep', limit: PAGE, offset })
      const groups = data?.['release-groups'] || []
      return {
        albums: groups.map(rg => albumFromReleaseGroup(rg)),
        next: nextOffset(offset, groups.length, data?.['release-group-count']),
      }
    },

    // Albums and EPs on a label: its releases, grouped to release groups.
    // A page of releases can repeat a group from an earlier page; the
    // catalogue drops those.
    async getLabelAlbums(mbid, { offset = 0 } = {}) {
      const data = await get('release', { label: mbid, inc: 'release-groups+artist-credits', limit: PAGE, offset })
      const releases = data?.releases || []
      const seen = new Set()
      const out = []
      for (const r of releases) {
        const rg = r['release-group']
        if (!rg?.id || seen.has(rg.id)) continue
        const type = (rg['primary-type'] || '').toLowerCase()
        if (type && type !== 'album' && type !== 'ep') continue
        seen.add(rg.id)
        out.push(albumFromReleaseGroup({ ...rg, 'artist-credit': rg['artist-credit'] || r['artist-credit'] }))
      }
      return { albums: out, next: nextOffset(offset, releases.length, data?.['release-count']) }
    },

    // Labels that released records by these artists, most often first:
    // tells apart labels that share a name (#562).
    async labelIdsForArtists(labelName, artistNames) {
      const names = artistNames.filter(Boolean).slice(0, 5)
      if (!names.length) return []
      const query = `label:"${escapeLucene(labelName)}" AND (${names.map(n => `artist:"${escapeLucene(n)}"`).join(' OR ')})`
      const data = await get('release', { query, limit: PAGE })
      const counts = new Map()
      for (const r of data?.releases || []) {
        for (const li of r['label-info'] || []) {
          const id = li.label?.id
          if (id) counts.set(id, (counts.get(id) || 0) + 1)
        }
      }
      return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => mbKey(id))
    },

    async getAlbum(mbid) {
      const stored = readStored(mbid)
      if (stored) return stored
      const rg = await get(`release-group/${mbid}`, { inc: 'artist-credits+releases+genres+url-rels' })
      const pick = pickRelease(rg.releases)
      const release = pick ? await get(`release/${pick.id}`, { inc: 'recordings+labels+artist-credits' }) : null
      const artistNames = creditArtists(rg['artist-credit']).map(a => a.name)
      const tracks = tracksFromRelease(release, artistNames)
      const label = release?.['label-info']?.find(li => li.label?.name)?.label.name || null
      const value = {
        album: albumFromReleaseGroup(rg, { label, totalTracks: release ? tracks.length : null }),
        tracks,
        links: linksFromRelations(rg.relations),
        // With the Spotify link, how the server finds it in Spotify (#397).
        barcode: release?.barcode || null,
      }
      writeStored(mbid, value)
      return value
    },
  }
}

function defaultStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

// The app's one shared client.
export const musicbrainz = createMusicBrainz()
