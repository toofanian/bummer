// A fake Spotify catalog for demo mode (#365): every library artist has more
// on "Spotify" than the library holds, and a few artists are only on Spotify.
// Generated from names, so it is the same on every load.

import { artistArt, coverArt, hashString, mulberry32 } from './seed'

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const idFor = text => {
  const rng = mulberry32(hashString(`catalog|${text}`))
  return Array.from({ length: 22 }, () => B62[Math.floor(rng() * 62)]).join('')
}

const WORDS = [
  'Harbour', 'Ember', 'Static', 'Lantern', 'Meridian', 'Hollow', 'Velvet', 'Signal', 'Cinder', 'Orchard',
  'Tidewater', 'Paper', 'Glass', 'Northern', 'Quiet', 'Copper', 'Midnight', 'Salt', 'Juniper', 'Atlas',
  'Driftwood', 'Satellite', 'Winter', 'Garden', 'Low', 'Golden', 'River', 'Echo', 'Distant', 'Feather',
]

// Fictional artists that aren't in the demo library.
const OUTSIDE = [
  ['Élodie Saint-Clair', 'Maison Bleue'],
  ['Trio Garance', 'Maison Bleue'],
  ['Moreau & Fils', 'Hinterland'],
  ['Basalt Choir', 'Gravel Pit Records'],
  ['Harbor Lights Ensemble', 'Tideline'],
  ['Kestrel Avenue', 'Driftwood Records'],
  ['Nilufar Saidova', 'Desert Bloom'],
  ['The Lantern Keepers', 'Blue Lantern'],
  ['Okonkwo Brass', 'Copperleaf'],
  ['Ivo Lindqvist', 'Norðurljós'],
]

function makeAlbum({ name, artist, label, year, type, tracks }) {
  return {
    service_id: idFor(`${artist.name}|${name}`),
    name,
    artists: [artist],
    release_date: String(year),
    release_date_precision: 'year',
    total_tracks: tracks,
    image_url: coverArt(name, artist.name),
    album_type: type,
    label: label ?? null,
    copyright: label ? `℗ ${year} ${label}` : null,
    added_at: null,
  }
}

// Releases beyond the library: a few albums, singles and maybe a compilation.
function extrasFor(artist, label, owned) {
  const rng = mulberry32(hashString(`extras|${artist.name}`))
  const word = () => WORDS[Math.floor(rng() * WORDS.length)]
  const years = owned.map(a => Number(String(a.release_date).slice(0, 4))).filter(Boolean)
  const first = years.length ? Math.min(...years) : 2008 + Math.floor(rng() * 10)
  const last = years.length ? Math.max(...years) : first + 8
  const yearIn = () => first - 2 + Math.floor(rng() * (last - first + 5))
  const out = []
  const count = 2 + Math.floor(rng() * 5)
  for (let i = 0; i < count; i++) {
    const kind = ['album', 'album', 'single', 'single', 'single'][Math.floor(rng() * 5)]
    const name = kind === 'single' ? `${word()}` : `${word()} ${word()}`
    out.push(makeAlbum({ name, artist, label, year: Math.min(yearIn(), 2026), type: kind, tracks: kind === 'single' ? 1 + Math.floor(rng() * 4) : 8 + Math.floor(rng() * 6) }))
  }
  if (owned[0] && rng() < 0.6) {
    out.push(makeAlbum({ name: `${owned[0].name} (Live)`, artist, label, year: Math.min(last + 1, 2026), type: 'album', tracks: 12 }))
  }
  if (rng() < 0.4) {
    out.push(makeAlbum({ name: `The Best of ${artist.name}`, artist, label, year: Math.min(last + 2, 2026), type: 'compilation', tracks: 18 }))
  }
  return out
}

const nameOf = a => (typeof a === 'string' ? a : a?.name)

export function createDemoCatalog(getLibrary) {
  let built = null
  let builtFrom = null

  function build() {
    const library = getLibrary()
    if (built && builtFrom === library.length) return built
    const artists = new Map() // name -> { artist, label, albums }
    for (const album of library) {
      for (const a of album.artists ?? []) {
        const name = nameOf(a)
        if (!name) continue
        const ref = { name, id: (typeof a === 'object' && a.id) || idFor(`artist|${name}`) }
        const entry = artists.get(name) ?? { artist: ref, labels: {}, albums: [], inLibrary: true }
        entry.albums.push(album)
        if (album.label) entry.labels[album.label] = (entry.labels[album.label] ?? 0) + 1
        artists.set(name, entry)
      }
    }
    for (const [name, label] of OUTSIDE) {
      if (!artists.has(name)) artists.set(name, { artist: { name, id: idFor(`artist|${name}`) }, labels: { [label]: 1 }, albums: [], inLibrary: false })
    }
    const byId = new Map(library.map(a => [a.service_id, a]))
    for (const entry of artists.values()) {
      const label = Object.entries(entry.labels).sort((x, y) => y[1] - x[1])[0]?.[0] ?? null
      const extras = extrasFor(entry.artist, label, entry.albums)
      for (const e of extras) if (!byId.has(e.service_id)) byId.set(e.service_id, e)
      entry.discography = [...entry.albums, ...extras.filter(e => !entry.albums.some(o => o.service_id === e.service_id))]
        .sort((x, y) => String(y.release_date).localeCompare(String(x.release_date)))
    }
    built = { artists, byId }
    builtFrom = library.length
    return built
  }

  const profile = entry => ({ id: entry.artist.id, name: entry.artist.name, image_url: artistArt(entry.artist.name) })

  function artist(id) {
    const entry = [...build().artists.values()].find(e => e.artist.id === id)
    return entry ? { artist: profile(entry), albums: entry.discography } : null
  }

  function search(text) {
    const q = text.trim().toLowerCase()
    const { artists, byId } = build()
    const score = name => (name.toLowerCase().startsWith(q) ? 0 : 1)
    const foundArtists = [...artists.values()]
      .filter(e => e.artist.name.toLowerCase().includes(q))
      .sort((a, b) => score(a.artist.name) - score(b.artist.name) || a.artist.name.localeCompare(b.artist.name))
      .slice(0, 10)
      .map(profile)
    const albums = [...byId.values()]
      .filter(a => a.name.toLowerCase().includes(q) || (a.artists ?? []).some(x => nameOf(x)?.toLowerCase().includes(q)))
      .slice(0, 10)
    return { artists: foundArtists, albums }
  }

  function label(name) {
    const q = name.trim().toLowerCase()
    return [...build().byId.values()].filter(a => a.label && a.label.toLowerCase().includes(q)).slice(0, 50)
  }

  return { artist, search, label, album: id => build().byId.get(id) ?? null }
}
