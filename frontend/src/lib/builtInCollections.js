// Built-in collections (#260): the record-store sections of your library,
// Genres and Decades. Read-only and computed here from the library and the
// artists' Spotify genres, so they change as soon as the library does. They
// live in their own views (Collections → Genres / Decades), apart from the
// collections people make.

// A genre or decade bin needs this many albums to be shown.
export const MIN_BIN_SIZE = 3

export function isBuiltInId(id) {
  return typeof id === 'string' && id.startsWith('builtin:')
}

// Store sections, in priority order. A Spotify genre is filed under the first
// section whose pattern matches it.
export const GENRE_SECTIONS = [
  ['Soundtracks', /soundtrack|\bscore\b|video game|\banime\b|musical|broadway|show tunes/],
  ['Classical', /classical|baroque|\bopera\b|orchestra|symphon|chamber music|choral|early music|string quartet|minimalism|\bcompositional\b/],
  ['Jazz', /jazz|bebop|hard bop|big band|\bswing\b|bossa nova/],
  ['Soul & R&B', /\bsoul\b|r&b|rhythm and blues|\bfunk|motown|disco|gospel|quiet storm|new jack swing/],
  ['Blues', /blues/],
  ['Hip-Hop', /hip hop|hip-hop|\brap\b|\btrap\b|\bdrill\b|grime|boom bap/],
  ['Latin', /latin|reggaeton|salsa|cumbia|bachata|samba|\bmpb\b|tango|merengue|corrido|\bbanda\b|mariachi|ranchera|bolero|urbano/],
  ['Reggae', /reggae|\bdub\b|dancehall|\bska\b|rocksteady/],
  ['Metal', /metal|grindcore|\bdoom\b|sludge|djent|deathcore/],
  ['Punk', /punk|hardcore|\bemo\b|screamo/],
  ['Electronic', /electronic|electronica|\bhouse\b|techno|trance|\bedm\b|\bidm\b|ambient|drum and bass|\bdnb\b|dubstep|downtempo|trip hop|synthwave|uk garage|breakbeat|jungle|\belectro\b|chillwave|vaporwave|bass music|footwork|glitch|chiptune|8-bit|future bass|\bdub techno\b|leftfield/],
  ['Folk & Country', /\bfolk|country|americana|bluegrass|singer-songwriter|honky tonk|outlaw/],
  ['World', /afro|highlife|world|celtic|flamenco|\bfado\b|bollywood|desi|arab|turkish|african|rumba|soukous|k-pop|j-pop|mandopop|cantopop|c-pop|enka|bhangra|qawwali|traditional|nordic|icelandic|chanson|balkan|klezmer/],
  ['Pop', /\bpop\b|pop$|^pop|synthpop|electropop|europop|bubblegum/],
  ['Rock', /rock|indie|alternative|grunge|shoegaze|psychedelic|britpop|new wave|post-punk|garage|\bsurf\b|stoner|noise|slowcore|math/],
]

export function genreSection(genre) {
  const g = String(genre || '').toLowerCase()
  if (!g) return null
  for (const [name, re] of GENRE_SECTIONS) {
    if (re.test(g)) return name
  }
  return null
}

function artistName(a) {
  return typeof a === 'string' ? a : a?.name
}

/**
 * The one store section an album is filed under, or null. Each of the album's
 * artists votes with their genres (the first artist counts double); ties go
 * to the section listed first.
 */
export function albumSection(album, artistGenres) {
  const scores = new Map()
  ;(album.artists || []).forEach((artist, i) => {
    const genres = artistGenres?.[artistName(artist)] || []
    for (const genre of genres) {
      const section = genreSection(genre)
      if (section) scores.set(section, (scores.get(section) || 0) + (i === 0 ? 2 : 1))
    }
  })
  let best = null
  let bestScore = 0
  for (const [name] of GENRE_SECTIONS) {
    const s = scores.get(name) || 0
    if (s > bestScore) { best = name; bestScore = s }
  }
  return best
}

export function releaseYear(album) {
  const y = parseInt(String(album.release_date || '').slice(0, 4), 10)
  return Number.isFinite(y) && y > 1000 ? y : null
}

// Record-store filing order: artist, ignoring a leading "The", then year.
function sortKeyArtist(album) {
  return String(artistName(album.artists?.[0]) || '').replace(/^the\s+/i, '').toLowerCase()
}
function byArtist(a, b) {
  return sortKeyArtist(a).localeCompare(sortKeyArtist(b)) || (releaseYear(a) || 0) - (releaseYear(b) || 0)
}
function byRelease(a, b) {
  return String(a.release_date || '').localeCompare(String(b.release_date || '')) || byArtist(a, b)
}
function isCompilation(album) {
  const artists = album.artists || []
  return artists.length === 1 && /^various artists$/i.test(artistName(artists[0]) || '')
}

function slug(s) {
  return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function bin(kind, id, name, albums) {
  return { kind, id, name, builtin: true, description: null, album_count: albums.length, albums }
}

/**
 * Genre bins, A–Z by name. Each album is filed in exactly one, the way a
 * record store files a record; albums inside are A–Z by artist. Albums with
 * no known genre, and Various Artists compilations, aren't filed.
 */
export function buildGenreBins(albums = [], artistGenres = {}) {
  const bins = new Map()
  for (const album of albums) {
    if (isCompilation(album)) continue
    const section = albumSection(album, artistGenres)
    if (!section) continue
    if (!bins.has(section)) bins.set(section, [])
    bins.get(section).push(album)
  }
  return [...bins.entries()]
    .filter(([, list]) => list.length >= MIN_BIN_SIZE)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, list]) => bin('genre', `builtin:genre:${slug(name)}`, name, [...list].sort(byArtist)))
}

/** Decade bins, newest decade first; albums inside in release order. */
export function buildDecadeBins(albums = []) {
  const decades = new Map()
  for (const album of albums) {
    const y = releaseYear(album)
    if (y == null) continue
    const d = Math.floor(y / 10) * 10
    if (!decades.has(d)) decades.set(d, [])
    decades.get(d).push(album)
  }
  return [...decades.entries()]
    .filter(([, list]) => list.length >= MIN_BIN_SIZE)
    .sort((a, b) => b[0] - a[0])
    .map(([d, list]) => bin('decade', `builtin:decade:${d}s`, `${d}s`, [...list].sort(byRelease)))
}

/**
 * Divider sections for a bin page, like the divider cards in a record bin:
 * genre bins split by the artist's first letter ("The" ignored, "#" for
 * anything that isn't A–Z), decade bins by year. Keeps the bin's order.
 */
export function binSections(bin) {
  const keyOf = bin.kind === 'decade'
    ? a => String(releaseYear(a) ?? '')
    : a => {
      const c = sortKeyArtist(a).normalize('NFD').charAt(0).toUpperCase()
      return /[A-Z]/.test(c) ? c : '#'
    }
  const sections = []
  for (const album of bin.albums) {
    const key = keyOf(album)
    const last = sections[sections.length - 1]
    if (last && last.title === key) last.albums.push(album)
    else sections.push({ title: key, albums: [album] })
  }
  return sections
}
