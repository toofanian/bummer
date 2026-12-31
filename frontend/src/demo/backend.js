// In-browser fake of the Bummer backend for demo mode.
//
// handle(method, path, body) answers every route the frontend calls with the
// same response shapes as the FastAPI routers in backend/routers/, from an
// in-memory copy of the seed data. Changes (new collections, folders, plays)
// are saved to localStorage so they survive a reload; reset() starts over.
// Nothing here talks to Supabase or Spotify.

import { artistGenresFor, createSeed, labelLogoFor, seedRotations, tracksFor } from './seed'

const ROTATIONS = ['core', 'high', 'low', 'situational']

export const DEMO_STORAGE_KEY = 'bummer_demo_state_v2'
const DAY = 86400000
const HOUR = 3600000
const MINUTE = 60000

const ok = body => ({ status: 200, body })
const created = body => ({ status: 201, body })
const noContent = () => ({ status: 204, body: null })
const error = (status, detail) => ({ status, body: { detail } })

function flatArtists(album) {
  return { ...album, artists: album.artists.map(a => (typeof a === 'string' ? a : a.name)) }
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-axxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
}

function shuffled(arr) {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const DEMO_RELEASES = [
  {
    version: 'v1.3.0',
    date: '2026-12-20T18:00:00Z',
    new: ['Long-press menu on albums and tracks', 'Release notes'],
    improved: ['Swipe from the left edge to go back', 'Sharper art in Now Playing'],
    fixed: ['Focus ring clipped around Play'],
  },
  {
    version: 'v1.2.1',
    date: '2026-12-18T23:15:00Z',
    new: [],
    improved: ['New landing page'],
    fixed: [],
  },
  {
    version: 'v1.2.0',
    date: '2026-12-17T18:41:00Z',
    new: ['Rotation levels'],
    improved: ['Swipe between tabs', 'Smarter Back', 'Now Playing polish'],
    fixed: ['No tile flicker while the library loads'],
  },
  {
    version: 'v1.1.0',
    date: '2026-12-13T20:00:00Z',
    new: ['Album pages', 'Artists and labels'],
    improved: ['Faster startup'],
    fixed: [],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-01T20:00:00Z',
    new: ['First release'],
    improved: [],
    fixed: [],
  },
  {
    version: 'v0.2.0',
    date: '2026-11-15T20:00:00Z',
    new: ['Tags and ratings'],
    improved: ['Bigger album grid'],
    fixed: [],
  },
  {
    version: 'v0.1.0',
    date: '2026-11-01T20:00:00Z',
    new: ['Library sync and playback'],
    improved: [],
    fixed: [],
  },
]

const DEMO_ROADMAP = [
  { label: 'Next', title: 'Tags', items: ['Tags in the Library filter, combined with genres, decades and rotation'] },
  { label: 'After', title: 'No streaming service needed', items: ['Sign up without a streaming service and save albums from a shared catalogue', 'A new first run that starts with an empty library', 'Find albums that aren\'t in your library yet'] },
  { label: 'Later', title: 'Apple Music', items: ['Use Bummer with an Apple Music library'] },
  { label: 'Someday', title: 'Ratings and reviews', items: ['Public ratings and reviews from your own collection'] },
]

export function createDemoBackend({ storage = null, now = () => Date.now() } = {}) {
  let state = load()

  function load() {
    try {
      const raw = storage?.getItem(DEMO_STORAGE_KEY)
      if (raw) return JSON.parse(raw)
    } catch { /* corrupt or unavailable: fall back to a fresh seed */ }
    return createSeed(new Date(now()))
  }

  function save() {
    try { storage?.setItem(DEMO_STORAGE_KEY, JSON.stringify(state)) } catch { /* storage full */ }
  }

  // Saved demo states from before #312 have no rotations: seed them then.
  const rotations = () => (state.rotations ||= seedRotations(state.albums))

  const albumById = id => state.albums.find(a => a.service_id === id)
  const anyAlbumById = id => albumById(id) || state.removedAlbums.find(a => a.service_id === id)
  const collectionById = id => state.collections.find(c => c.id === id)
  const tagById = id => state.tags.find(t => t.id === id)
  const iso = ms => new Date(ms).toISOString()

  // --- playback simulation ---------------------------------------------------

  function settle() {
    const p = state.playback
    const album = albumById(p.album_id)
    if (!album) return null
    const tracks = tracksFor(album)
    const t = now()
    if (p.is_playing) {
      p.position_ms += t - p.updated_at
      // Track ended: move on, wrapping to the start of the album.
      while (p.position_ms >= tracks[p.track_index].duration_ms) {
        p.position_ms -= tracks[p.track_index].duration_ms
        trackPlayedThrough(album.service_id, p.track_index, tracks.length)
        p.track_index = (p.track_index + 1) % tracks.length
      }
    }
    p.updated_at = t
    return { album, tracks }
  }

  // Album plays (#419): three tracks in a row played through, like the real
  // backend reads from Spotify's recently played list. A finished listen
  // waits in pendingPlays until the app asks for a history sync.
  function trackPlayedThrough(albumId, index, trackCount) {
    const run = state.listenRun
    state.listenRun = run && run.album_id === albumId && run.index + 1 === index
      ? { ...run, index, length: run.length + 1 }
      : { album_id: albumId, index, length: 1, counted: false }
    if (!state.listenRun.counted && state.listenRun.length >= Math.min(3, trackCount)) {
      state.listenRun.counted = true
      ;(state.pendingPlays ||= []).push({ album_id: albumId, played_at: iso(now()) })
    }
  }

  function syncHistory() {
    const pending = state.pendingPlays || []
    state.pendingPlays = []
    state.playHistory.unshift(...pending.slice().reverse())
    return ok({ logged: pending.length })
  }

  // Test and demo hook: n tracks of the album played through from the start.
  function simulateListen(albumId, n) {
    const album = albumById(albumId)
    if (!album) return
    const count = tracksFor(album).length
    state.listenRun = null
    for (let i = 0; i < Math.min(n, count); i++) trackPlayedThrough(albumId, i, count)
  }

  function setTrack(albumId, index, playing = true) {
    // Starting or skipping a track interrupts the listen.
    state.listenRun = null
    Object.assign(state.playback, { album_id: albumId, track_index: index, position_ms: 0, is_playing: playing, updated_at: now() })
  }

  function playbackState() {
    const current = settle()
    const p = state.playback
    const device = state.devices.find(d => d.id === p.device_id)
    if (!current) return { is_playing: false, context_uri: null, track: null, device: null }
    const track = current.tracks[p.track_index]
    return {
      is_playing: p.is_playing,
      context_uri: `spotify:album:${current.album.service_id}`,
      track: {
        service_id: track.service_id,
        linked_from_service_id: null,
        name: track.name,
        album: current.album.name,
        album_service_id: current.album.service_id,
        artists: track.artists,
        progress_ms: p.position_ms,
        duration_ms: track.duration_ms,
        image_url: current.album.image_url,
      },
      device: device ? { id: device.id, name: device.name, type: device.type, volume_percent: p.volume_percent } : null,
    }
  }

  function play({ context_uri, track_uri } = {}) {
    settle()
    if (!state.playback.device_id) return error(409, 'no_device')
    if (track_uri) {
      const trackId = track_uri.replace('spotify:track:', '')
      const album = albumById(trackId.slice(0, 22))
      const index = album ? tracksFor(album).findIndex(t => t.service_id === trackId) : -1
      if (index < 0) return error(404, 'Track not found')
      setTrack(album.service_id, index)
    } else if (context_uri) {
      const album = albumById(context_uri.replace('spotify:album:', ''))
      if (!album) return error(404, 'Album not found')
      setTrack(album.service_id, 0)
    } else {
      state.playback.is_playing = true
    }
    return noContent()
  }

  function skip(delta) {
    const current = settle()
    if (!current) return noContent()
    const n = current.tracks.length
    setTrack(current.album.service_id, (state.playback.track_index + delta + n) % n, state.playback.is_playing)
    return noContent()
  }

  // --- connected apps (#453) -------------------------------------------------
  // A demo Claude that is already connected and made a few changes, which are
  // real in the demo data, so Undo in Settings really reverses them.

  const DEMO_CLAUDE = { id: 'demo-claude', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }

  function mcp() {
    if (state.mcp) return state.mcp
    const t = now()
    const changes = []
    const tag = state.collections.find(c => (state.collectionAlbums[c.id] || []).length >= 2)
    if (tag) {
      const have = new Set(state.collectionAlbums[tag.id])
      const add = state.albums.filter(a => !have.has(a.service_id)).slice(0, 3).map(a => a.service_id)
      state.collectionAlbums[tag.id] = [...state.collectionAlbums[tag.id], ...add]
      changes.push({
        id: randomId(), client_id: DEMO_CLAUDE.id, client_name: 'Claude', tool: 'tag_albums',
        summary: `Tagged ${add.length} albums "${tag.name}"`, album_count: add.length,
        created_at: iso(t - 4 * MINUTE), undone_at: null,
        undo: [{ op: 'untag', tag_id: tag.id, album_ids: add }],
      })
    }
    const unrated = state.albums.filter(a => !rotations()[a.service_id]).slice(0, 4).map(a => a.service_id)
    unrated.forEach(id => { rotations()[id] = 'core' })
    changes.push({
      id: randomId(), client_id: DEMO_CLAUDE.id, client_name: 'Claude', tool: 'set_rotation',
      summary: `Set ${unrated.length} albums to Core`, album_count: unrated.length,
      created_at: iso(t - 3 * MINUTE), undone_at: null,
      undo: [{ op: 'rotation', set_to: 'core', previous: Object.fromEntries(unrated.map(id => [id, null])) }],
    })
    if (state.collections[1]) {
      changes.push({
        id: randomId(), client_id: DEMO_CLAUDE.id, client_name: 'Claude', tool: 'rename_tag',
        summary: `Renamed tag "${state.collections[1].name}" to "${state.collections[1].name} (old)"`, album_count: 0,
        created_at: iso(t - 26 * HOUR), undone_at: iso(t - 25 * HOUR), undo: [],
      })
    }
    state.mcp = {
      grants: [{ client: DEMO_CLAUDE, scopes: [], granted_at: iso(t - 2 * DAY) }],
      changes: changes.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    }
    save()
    return state.mcp
  }

  function undoMcpChange(id) {
    const change = mcp().changes.find(c => c.id === id)
    if (!change) return error(404, 'No such change')
    if (change.undone_at) return { status: 409, body: { detail: 'That change was already undone', code: 'undo_conflict' } }
    let kept = 0
    for (const op of change.undo) {
      if (op.op === 'untag') {
        const drop = new Set(op.album_ids)
        state.collectionAlbums[op.tag_id] = (state.collectionAlbums[op.tag_id] || []).filter(a => !drop.has(a))
      } else if (op.op === 'rotation') {
        for (const [albumId, previous] of Object.entries(op.previous)) {
          if (rotations()[albumId] !== op.set_to) { kept++; continue }
          if (previous) rotations()[albumId] = previous
          else delete rotations()[albumId]
        }
      }
    }
    change.undone_at = iso(now())
    return ok({ undone: id, summary: change.summary, kept_later_edits: kept })
  }

  // The fake Supabase OAuth server API (supabase.auth.oauth) for demo mode.
  const oauth = {
    getAuthorizationDetails(authorizationId) {
      return {
        authorization_id: authorizationId,
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        client: DEMO_CLAUDE,
        user: { id: 'demo', email: 'demo.listener@demo.invalid' },
        scope: 'openid email profile',
      }
    },
    approveAuthorization() {
      const m = mcp()
      m.grants = [{ client: DEMO_CLAUDE, scopes: [], granted_at: iso(now()) }, ...m.grants.filter(g => g.client.id !== DEMO_CLAUDE.id)]
      save()
      // A real approval sends the browser back to the app; the demo stays.
      return { redirect_url: null }
    },
    denyAuthorization() { return { redirect_url: null } },
    listGrants() { return mcp().grants },
    revokeGrant({ clientId }) {
      const m = mcp()
      m.grants = m.grants.filter(g => g.client.id !== clientId)
      save()
      return {}
    },
  }

  // The library export (#442): the same JSON shape as backend/routers/export.py
  // (its "about" and "fields" text lives there; the demo keeps a short note).
  function exportLibrary() {
    const rot = rotations()
    const paths = {}
    const pathOf = (id, seen = new Set()) => {
      if (paths[id]) return paths[id]
      const t = tagById(id)
      const parent = t.parent_tag_id && tagById(t.parent_tag_id) && !seen.has(t.parent_tag_id) ? t.parent_tag_id : null
      seen.add(id)
      return (paths[id] = parent ? `${pathOf(parent, seen)} / ${t.name}` : t.name)
    }
    state.tags.forEach(t => pathOf(t.id))
    const tags = state.collections.map(c => ({
      name: c.name,
      description: c.description ?? null,
      created_at: c.created_at ?? null,
      folders: state.collectionTags.filter(r => r.collection_id === c.id && paths[r.tag_id]).map(r => paths[r.tag_id]),
      album_spotify_ids: [...(state.collectionAlbums[c.id] || [])],
    }))
    const tagsByAlbum = {}
    for (const t of tags) for (const sid of t.album_spotify_ids) (tagsByAlbum[sid] ||= []).push({ name: t.name, folders: t.folders })
    const albums = state.albums.map(a => ({
      title: a.name,
      artists: a.artists || [],
      release_date: a.release_date || null,
      added_at: a.added_at || null,
      label: a.label || null,
      rotation: rot[a.service_id] || null,
      tier: null,
      tags: tagsByAlbum[a.service_id] || [],
      spotify_id: a.service_id,
      spotify_url: `https://open.spotify.com/album/${a.service_id}`,
    }))
    const folders = state.tags.map(t => ({
      name: t.name,
      path: paths[t.id],
      parent_path: t.parent_tag_id ? paths[t.parent_tag_id] ?? null : null,
      position: t.position ?? 0,
    }))
    return ok({
      format: 'bummer-library-export',
      version: 2,
      exported_at: iso(now()).replace(/\.\d{3}Z$/, 'Z'),
      about: 'A Bummer music library export (demo data).',
      counts: { albums: albums.length, tags: tags.length, folders: folders.length },
      fields: {},
      albums,
      tags,
      folders,
    })
  }

  // --- reads shared by several routes ----------------------------------------

  function albumIndex() {
    const out = {}
    for (const c of state.collections) {
      const ids = state.collectionAlbums[c.id] || []
      const covers = []
      for (const sid of ids) {
        const a = albumById(sid)
        if (!a) continue
        covers.push({ service_id: sid, name: a.name, image_url: a.image_url })
        if (covers.length === 4) break
      }
      out[c.id] = { album_ids: [...ids], covers }
    }
    return out
  }

  function playsSince(days) {
    const cutoff = now() - days * DAY
    return state.playHistory.filter(p => new Date(p.played_at).getTime() >= cutoff)
  }

  function countBy(items, key) {
    const counts = new Map()
    for (const it of items) counts.set(key(it), (counts.get(key(it)) || 0) + 1)
    return counts
  }

  function topN(counts, n) {
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
  }

  function home() {
    const seen = new Set()
    const recentIds = []
    for (const p of state.playHistory) {
      if (!seen.has(p.album_id)) { seen.add(p.album_id); recentIds.push(p.album_id) }
    }
    const recentlyPlayed = recentIds.slice(0, 60).map(albumById).filter(Boolean)
    const playedLately = new Set(playsSince(60).map(p => p.album_id))
    const recentSet = new Set(recentIds.slice(0, 60))
    const recentArtists = new Set(recentlyPlayed.flatMap(a => a.artists.map(x => x.name)))
    return {
      recently_played: recentlyPlayed,
      rediscover: shuffled(state.albums.filter(a => !playedLately.has(a.service_id))).slice(0, 60),
      recommended: shuffled(state.albums.filter(a => !recentSet.has(a.service_id) && a.artists.some(x => recentArtists.has(x.name)))).slice(0, 60),
      recently_added: [...state.albums].sort((a, b) => (a.added_at < b.added_at ? 1 : -1)).slice(0, 60),
    }
  }

  function digestHistory() {
    const days = new Map()
    for (const p of playsSince(30)) {
      const day = p.played_at.slice(0, 10)
      if (!days.has(day)) days.set(day, [])
      const album = anyAlbumById(p.album_id)
      days.get(day).push({
        album: album ? flatArtists(album) : { service_id: p.album_id, name: null, artists: null, image_url: null },
        played_at: p.played_at,
      })
    }
    return { days: [...days.entries()].map(([date, plays]) => ({ date, plays })), gaps: demoGaps() }
  }

  // One stretch of untracked listening (#424): inside the first quiet spell
  // of three hours or more between two plays.
  function demoGaps() {
    const plays = playsSince(30)
    for (let i = 0; i + 1 < plays.length; i++) {
      const newer = new Date(plays[i].played_at).getTime()
      const older = new Date(plays[i + 1].played_at).getTime()
      if (newer - older >= 3 * HOUR) {
        return [{ start: new Date(older + 40 * MINUTE).toISOString(), end: new Date(newer - 40 * MINUTE).toISOString() }]
      }
    }
    return []
  }

  function digestStats() {
    const plays = playsSince(30)
    if (!plays.length) return { period_days: 30, top_albums: [], top_artists: [] }
    const albumCounts = countBy(plays, p => p.album_id)
    const artistCounts = new Map()
    for (const [aid, count] of albumCounts) {
      for (const artist of anyAlbumById(aid)?.artists || []) {
        artistCounts.set(artist.name, (artistCounts.get(artist.name) || 0) + count)
      }
    }
    return {
      period_days: 30,
      top_albums: topN(albumCounts, 10)
        .filter(([aid]) => anyAlbumById(aid))
        .map(([aid, play_count]) => ({ album: flatArtists(anyAlbumById(aid)), play_count })),
      top_artists: topN(artistCounts, 10).map(([artist, play_count]) => ({
        artist,
        play_count,
        image_url: state.artistImages[artist] ?? null,
      })),
    }
  }

  function digestChangelog() {
    const cutoff = now() - 30 * DAY
    const rows = state.libraryChanges
      .filter(r => new Date(r.changed_at).getTime() >= cutoff)
      .sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1))
    const added = new Map()
    const removed = new Map()
    for (const r of rows) {
      for (const id of r.added_ids) if (!added.has(id)) added.set(id, r.changed_at)
      for (const id of r.removed_ids) if (!removed.has(id)) removed.set(id, r.changed_at)
    }
    const events = []
    for (const [id, at] of added) {
      if (removed.has(id)) {
        const r = removed.get(id)
        events.push({ id, type: 'bounced', changed_at: at > r ? at : r })
      } else {
        events.push({ id, type: 'added', changed_at: at })
      }
    }
    for (const [id, at] of removed) if (!added.has(id)) events.push({ id, type: 'removed', changed_at: at })
    events.sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1))
    const days = new Map()
    for (const e of events) {
      const album = anyAlbumById(e.id)
      if (!album) continue
      const day = e.changed_at.slice(0, 10)
      if (!days.has(day)) days.set(day, [])
      days.get(day).push({ type: e.type, album: flatArtists(album), changed_at: e.changed_at })
    }
    return { days: [...days.entries()].map(([date, evts]) => ({ date, events: evts })) }
  }

  // --- tags ------------------------------------------------------------------

  function siblings(parentId) {
    return state.tags.filter(t => (t.parent_tag_id ?? null) === (parentId ?? null))
  }

  function deleteTag(id) {
    const doomed = new Set([id])
    let grew = true
    while (grew) {
      grew = false
      for (const t of state.tags) {
        if (t.parent_tag_id && doomed.has(t.parent_tag_id) && !doomed.has(t.id)) { doomed.add(t.id); grew = true }
      }
    }
    state.tags = state.tags.filter(t => !doomed.has(t.id))
    state.collectionTags = state.collectionTags.filter(r => !doomed.has(r.tag_id))
  }

  // --- routes ----------------------------------------------------------------

  const routes = [
    ['GET', '/health', () => ok({ status: 'ok', sha: 'demo' })],

    // release notes (#382): fixed sample entries and roadmap; the real ones come from GitHub.
    ['GET', '/release-notes', () => ok({ releases: DEMO_RELEASES, roadmap: DEMO_ROADMAP })],

    // auth
    ['GET', '/auth/spotify-status', () => (state.spotifyConnected === false
      ? ok({ has_credentials: false, client_id: null })
      : ok({ has_credentials: true, client_id: state.spotifyClientId ?? 'demo-client-id' }))],
    ['POST', '/auth/refresh-spotify-token', () => ok({ access_token: `demo-${now()}`, expires_at: iso(now() + 3600000) })],
    ['POST', '/auth/spotify-token', (_, body) => {
      state.spotifyConnected = true
      state.spotifyClientId = body?.client_id ?? 'demo-client-id'
      return ok({ status: 'ok' })
    }],

    // onboarding wizard (#239). Client IDs starting 0000 / ffff show the
    // "unknown Client ID" and "redirect URI missing" errors; eeee fails the
    // connection test as a different Spotify account (#395).
    ['POST', '/onboarding/check-client-id', (_, body) => {
      const id = body?.client_id ?? ''
      if (!/^[0-9a-f]{32}$/.test(id)) return error(422, 'Client ID must be 32 lowercase hex characters')
      if (id.startsWith('0000')) return ok({ status: 'invalid_client' })
      if (id.startsWith('ffff')) return ok({ status: 'redirect_mismatch' })
      return ok({ status: 'ok' })
    }],
    ['GET', '/onboarding/test-connection', () => (state.spotifyClientId?.startsWith('eeee')
      ? ok({ ok: false, code: 'account_not_allowed' })
      : ok({ ok: true, display_name: 'Demo Listener', saved_albums: state.albums.length }))],
    ['GET', '/onboarding/progress', () => ok(state.onboardingProgress ?? { step: null, client_id: null, updated_at: null })],
    ['PUT', '/onboarding/progress', (_, body) => {
      state.onboardingProgress = { step: body?.step ?? null, client_id: body?.client_id ?? null, updated_at: iso(now()) }
      return ok({ saved: true })
    }],
    ['DELETE', '/onboarding/progress', () => { state.onboardingProgress = null; return ok({ status: 'ok' }) }],
    ['DELETE', '/auth/spotify-token', () => ok({ status: 'ok' })],
    ['DELETE', '/auth/account', () => { reset(); return ok({ deleted: true }) }],
    // connected apps (#453)
    ['GET', '/mcp/info', () => ok({ server_url: '/api/mcp', tools: [] })],
    ['GET', '/mcp/changes', () => ok({ changes: mcp().changes.map(c => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'undo'))) })],
    ['POST', '/mcp/changes/:id/undo', ({ id }) => undoMcpChange(id)],
    ['GET', '/auth/apple-music/status', () => ok({ has_credentials: false })],
    ['GET', '/auth/apple-music/developer-token', () => error(503, 'Apple Music is not available in demo mode')],
    ['POST', '/auth/apple-music/token', () => error(503, 'Apple Music is not available in demo mode')],
    ['DELETE', '/auth/apple-music/token', () => ok({ status: 'ok' })],

    // library
    // Everything the app loads on open (#317), built from the separate
    // routes below so the two can't disagree.
    ['GET', '/startup', () => {
      const part = (path, pick = b => b) => {
        const res = handle('GET', path)
        return res.status === 200 ? pick(res.body) : null
      }
      return ok({
        library: part('/library/albums'),
        collections: part('/collections'),
        album_index: part('/collections/album-index', b => b.collections),
        collection_folders: part('/collection-folders'),
        folders: part('/folders'),
        label_aliases: part('/labels/aliases', b => b.aliases),
        listen_counts: part('/library/listen-counts', b => b.counts),
        // Label logos already looked up, as the server's cache sends them.
        label_logos: { ...state.labelLogos },
        label_logos_stale: [],
      })
    }],
    ['GET', '/library/albums', () => ok({ albums: state.albums, total: state.albums.length, last_synced: iso(now() - 3600000) })],
    ['POST', '/library/sync', (_, body) => {
      const offset = body?.offset
      if (!Number.isInteger(offset) || offset < 0 || offset % 50 !== 0) {
        return error(400, 'offset must be a non-negative multiple of 50')
      }
      const page = state.albums.slice(offset, offset + 50)
      return ok({
        albums: page,
        synced_this_page: page.length,
        spotify_total: state.albums.length,
        next_offset: offset + page.length,
        done: offset + 50 >= state.albums.length,
      })
    }],
    ['POST', '/library/sync-complete', () => ok({ total: state.albums.length })],
    ['GET', '/library/albums/:id/tracks', ({ id }) => {
      const album = albumById(id)
      if (!album) return error(404, 'Album not found')
      return ok({
        tracks: tracksFor(album).map(t => ({
          service_id: t.service_id,
          track_number: t.track_number,
          name: t.name,
          duration: formatDuration(t.duration_ms),
          duration_ms: t.duration_ms,
          artists: t.artists,
        })),
      })
    }],
    ['GET', '/library/albums/:id/stats', ({ id }) => {
      // playHistory is kept newest first.
      const plays = state.playHistory.filter(p => p.album_id === id)
      return ok({ play_count: plays.length, last_played_at: plays[0]?.played_at ?? null })
    }],
    ['GET', '/library/listen-counts', () => ok({ counts: Object.fromEntries(countBy(state.playHistory, p => p.album_id)) })],
    ['GET', '/library/artist-images', () => ok({ artist_images: state.artistImages })],
    ['POST', '/library/label-logos', (_, body) => {
      const answers = Object.fromEntries((body?.labels ?? []).map(l => [l.key, labelLogoFor(l.name)]))
      state.labelLogos = { ...state.labelLogos, ...answers }
      return ok({ label_logos: answers, pending: 0 })
    }],
    ['GET', '/library/artist-genres', () => ok({ artist_genres: artistGenresFor(state.albums) })],

    // home
    ['GET', '/home', () => ok(home())],
    ['POST', '/home/history/log', (_, body) => {
      state.playHistory.unshift({ album_id: body?.album_id, played_at: iso(now()) })
      return noContent()
    }],
    ['POST', '/home/history/sync', () => syncHistory()],

    // digest
    ['GET', '/digest/history', () => ok(digestHistory())],
    ['GET', '/digest/stats', () => ok(digestStats())],
    ['GET', '/digest/changelog', () => ok(digestChangelog())],

    // export
    ['GET', '/export', () => exportLibrary()],

    // label aliases (#210)
    ['GET', '/labels/aliases', () => ok({ aliases: { ...(state.labelAliases ||= {}) } })],
    ['PUT', '/labels/aliases/:key', ({ key }, body) => {
      if (!body?.canonical) return error(422, 'canonical is required')
      ;(state.labelAliases ||= {})[key] = body.canonical
      return ok({ raw_key: key, canonical: body.canonical })
    }],
    ['DELETE', '/labels/aliases/:key', ({ key }) => {
      if (!state.labelAliases || !(key in state.labelAliases)) return error(404, 'Alias not found')
      delete state.labelAliases[key]
      return ok({ deleted: true })
    }],

    // album metadata: rotation (#312); tiers are backend only, hidden in the UI
    ['GET', '/metadata/all', () => ok(Object.fromEntries(
      Object.entries(rotations()).map(([id, rotation]) => [id, { tier: null, rotation }]),
    ))],
    ['PUT', '/metadata/:id/rotation', ({ id }, body) => {
      if (!ROTATIONS.includes(body?.rotation)) return error(422, 'rotation must be core, high, low or situational')
      rotations()[id] = body.rotation
      return ok({ service_id: id, tier: null, rotation: body.rotation })
    }],
    ['DELETE', '/metadata/:id/rotation', ({ id }) => {
      delete rotations()[id]
      return ok({ service_id: id, tier: null, rotation: null })
    }],

    // collections
    ['GET', '/collections', () => ok(
      [...state.collections]
        .sort((a, b) => a.position - b.position)
        .map(c => ({ ...c, album_count: (state.collectionAlbums[c.id] || []).length })),
    )],
    ['GET', '/collections/album-index', () => ok({ collections: albumIndex() })],
    ['POST', '/collections', (_, body) => {
      if (!body?.name) return error(422, 'name is required')
      const position = Math.max(-1, ...state.collections.map(c => c.position)) + 1
      const c = { id: randomId(), name: body.name, description: null, cover_album_id: null, position, created_at: iso(now()), updated_at: iso(now()) }
      state.collections.push(c)
      state.collectionAlbums[c.id] = []
      return created(c)
    }],
    ['PUT', '/collections/reorder', (_, body) => {
      ;(body?.collection_ids || []).forEach((id, i) => { const c = collectionById(id); if (c) c.position = i })
      return ok({ reordered: true })
    }],
    ['DELETE', '/collections/:id', ({ id }) => {
      state.collections = state.collections.filter(c => c.id !== id)
      delete state.collectionAlbums[id]
      state.collectionTags = state.collectionTags.filter(r => r.collection_id !== id)
      return ok({ deleted: true })
    }],
    ['PATCH', '/collections/:id', ({ id }, body) => {
      const c = collectionById(id)
      if (!c) return error(404, 'Collection not found')
      c.name = body?.name ?? c.name
      return ok(c)
    }],
    ['PUT', '/collections/:id/description', ({ id }, body) => {
      const c = collectionById(id)
      if (!c) return error(404, 'Collection not found')
      c.description = body?.description ?? null
      return ok(c)
    }],
    ['PUT', '/collections/:id/cover', ({ id }, body) => {
      const c = collectionById(id)
      if (!c) return error(404, 'Collection not found')
      c.cover_album_id = body?.cover_album_id ?? null
      return ok(c)
    }],
    ['POST', '/collections/:id/albums', ({ id }, body) => {
      const ids = (state.collectionAlbums[id] ||= [])
      if (!ids.includes(body?.service_id)) ids.push(body?.service_id)
      return created({ collection_id: id, service_id: body?.service_id, position: ids.indexOf(body?.service_id) })
    }],
    ['POST', '/collections/:id/albums/bulk', ({ id }, body) => {
      const ids = (state.collectionAlbums[id] ||= [])
      const incoming = body?.service_ids || []
      for (const sid of incoming) if (!ids.includes(sid)) ids.push(sid)
      return created({ added: incoming.length, album_count: ids.length })
    }],
    ['PUT', '/collections/:id/albums/reorder', ({ id }, body) => {
      const ids = state.collectionAlbums[id] || []
      const order = (body?.album_ids || []).filter(sid => ids.includes(sid))
      state.collectionAlbums[id] = [...order, ...ids.filter(sid => !order.includes(sid))]
      return ok({ reordered: true })
    }],
    ['DELETE', '/collections/:id/albums/:albumId', ({ id, albumId }) => {
      state.collectionAlbums[id] = (state.collectionAlbums[id] || []).filter(sid => sid !== albumId)
      return ok({ deleted: true })
    }],
    ['GET', '/collections/:id/albums', ({ id }) => ok({
      albums: (state.collectionAlbums[id] || []).map(albumById).filter(Boolean).map(flatArtists),
    })],
    ['GET', '/collection-folders', () => {
      const map = {}
      for (const r of state.collectionTags) (map[r.collection_id] ||= []).push(r.tag_id)
      return ok(map)
    }],
    ['PUT', '/collections/:id/folders', ({ id }, body) => {
      if (!collectionById(id)) return error(404, 'Collection not found')
      const folderIds = body?.folder_ids || []
      if (folderIds.some(t => !tagById(t))) return error(400, 'Unknown folder')
      state.collectionTags = state.collectionTags
        .filter(r => r.collection_id !== id)
        .concat(folderIds.map(tag_id => ({ collection_id: id, tag_id })))
      return ok({ ok: true })
    }],

    // folders (stored like the DB: state.tags rows, state.collectionTags links)
    ['GET', '/folders', () => ok([...state.tags].sort((a, b) => a.position - b.position))],
    ['POST', '/folders', (_, body) => {
      const parent = body?.parent_tag_id ?? null
      if (!body?.name) return error(422, 'name is required')
      if (siblings(parent).some(t => t.name === body.name)) return error(409, 'Folder with that name already exists at this level')
      const tag = {
        id: randomId(),
        name: body.name,
        parent_tag_id: parent,
        position: Math.max(-1, ...siblings(parent).map(t => t.position)) + 1,
        created_at: iso(now()),
      }
      state.tags.push(tag)
      return created(tag)
    }],
    ['PUT', '/folders/reorder', (_, body) => {
      ;(body?.folder_ids || []).forEach((id, i) => { const t = tagById(id); if (t) t.position = i })
      return ok({ ok: true })
    }],
    ['PATCH', '/folders/:id', ({ id }, body) => {
      const t = tagById(id)
      if (!t) return error(404, 'Folder not found')
      t.name = body?.name ?? t.name
      return ok(t)
    }],
    ['DELETE', '/folders/:id', ({ id }) => {
      if (!tagById(id)) return error(404, 'Folder not found')
      deleteTag(id)
      return noContent()
    }],
    ['PUT', '/folders/:id/move', ({ id }, body) => {
      const t = tagById(id)
      if (!t) return error(404, 'Folder not found')
      t.parent_tag_id = body?.parent_tag_id ?? null
      t.position = body?.position ?? 0
      return ok(t)
    }],

    // playback
    ['GET', '/playback/state', () => ok(playbackState())],
    ['PUT', '/playback/pause', () => { settle(); state.playback.is_playing = false; return noContent() }],
    ['PUT', '/playback/play', (_, body) => play(body)],
    ['POST', '/playback/next', () => skip(1)],
    ['POST', '/playback/previous', () => skip(-1)],
    ['PUT', '/playback/volume', (_, body) => { state.playback.volume_percent = body?.volume_percent ?? 50; return noContent() }],
    ['PUT', '/playback/seek', (_, body) => { settle(); state.playback.position_ms = body?.position_ms ?? 0; return noContent() }],
    ['GET', '/playback/devices', () => ok(state.devices.map(d => ({
      id: d.id, name: d.name, type: d.type, is_active: d.id === state.playback.device_id,
    })))],
    ['PUT', '/playback/transfer', (_, body) => {
      const device = state.devices.find(d => d.id === body?.device_id)
      if (!device) return error(409, 'no_device')
      if (device.restricted) return error(409, 'restricted_device')
      settle()
      state.playback.device_id = device.id
      return noContent()
    }],
    ['GET', '/playback/queue', () => {
      const current = settle()
      if (!current) return ok({ currently_playing: null, queue: [] })
      const { album, tracks } = current
      const i = state.playback.track_index
      const t = tracks[i]
      return ok({
        currently_playing: { name: t.name, artists: t.artists, album: album.name },
        queue: tracks.slice(i + 1, i + 21).map(q => ({
          name: q.name, artists: q.artists, album: album.name, duration_ms: q.duration_ms, uri: `spotify:track:${q.service_id}`,
        })),
      })
    }],
  ].map(([method, pattern, fn]) => {
    const keys = []
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)' })}$`)
    return { method, re, keys, fn }
  })

  function handle(method, rawPath, body) {
    const path = rawPath.split('?')[0].replace(/\/+$/, '') || '/'
    const m = method.toUpperCase()
    for (const r of routes) {
      if (r.method !== m) continue
      const match = path.match(r.re)
      if (!match) continue
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]))
      const res = r.fn(params, body)
      if (m !== 'GET') save()
      return res
    }
    return error(404, 'Not Found')
  }

  function reset() {
    try { storage?.removeItem(DEMO_STORAGE_KEY) } catch { /* ignore */ }
    state = createSeed(new Date(now()))
  }

  // Show the onboarding wizard: forget the Spotify connection and progress.
  function startOnboarding() {
    state.spotifyConnected = false
    state.spotifyClientId = null
    state.onboardingProgress = null
    save()
  }

  return {
    handle,
    reset,
    startOnboarding,
    simulateListen,
    oauth,
    get state() { return state },
    collectionTags: () => state.collectionTags,
  }
}
