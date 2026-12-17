// Seed data for demo mode: a fictional listener with a realistic library.
//
// Everything here is made up (artists, albums, labels, covers) and generated
// deterministically from a fixed random seed. Dates are relative to `now`, so
// "recently played" and the 30-day digest always have content.
//
// The seed deliberately includes edge cases for UI review: folders nested
// seven levels deep, empty folders and collections, a collection in two
// folders, very long names, unicode, albums with no label or no cover,
// many-artist collaborations, singles and 40-track box sets.

const DAY = 86400000

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

function makeIds(rng) {
  const spotifyId = () => Array.from({ length: 22 }, () => B62[Math.floor(rng() * 62)]).join('')
  const hex = n => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('')
  const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
  return { spotifyId, uuid }
}

export function hashString(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function svgUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function escapeXml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]))
}

// Generated cover art: a gradient plus a simple shape, picked from the title.
export function coverArt(title, artist) {
  const h = hashString(`${title}|${artist}`)
  const hue1 = h % 360
  const hue2 = (hue1 + 40 + ((h >>> 9) % 140)) % 360
  const shape = (h >>> 17) % 4
  const shapes = [
    '<circle cx="150" cy="150" r="82" fill="rgba(255,255,255,0.18)"/>',
    '<rect x="70" y="70" width="160" height="160" transform="rotate(45 150 150)" fill="rgba(0,0,0,0.16)"/>',
    '<path d="M0 220 Q150 120 300 220 V300 H0Z" fill="rgba(255,255,255,0.14)"/>',
    '<g fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="6"><circle cx="150" cy="150" r="40"/><circle cx="150" cy="150" r="80"/><circle cx="150" cy="150" r="120"/></g>',
  ]
  const label = escapeXml(title.length > 22 ? `${title.slice(0, 21)}…` : title)
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue1},55%,42%)"/><stop offset="1" stop-color="hsl(${hue2},60%,22%)"/>` +
    `</linearGradient></defs><rect width="300" height="300" fill="url(#g)"/>${shapes[shape]}` +
    `<text x="20" y="276" font-family="Helvetica,Arial,sans-serif" font-size="20" font-weight="700" fill="rgba(255,255,255,0.85)">${label}</text>` +
    `</svg>`
  )
}

// A made-up record-label logo (#277): a mark and the name, black on clear,
// or white on clear (`dark`) for every third label. About a third of labels
// get none, to show the cover fallback.
export function labelLogoFor(name) {
  const h = hashString(name.toLowerCase())
  if (h % 3 === 0) return null
  const dark = h % 7 === 0
  const ink = dark ? '#fff' : `hsl(${h % 360},45%,28%)`
  const text = escapeXml(name.length > 16 ? `${name.slice(0, 15)}…` : name)
  const marks = [
    `<circle cx="100" cy="70" r="38" fill="none" stroke="${ink}" stroke-width="10"/><circle cx="100" cy="70" r="10" fill="${ink}"/>`,
    `<rect x="62" y="32" width="76" height="76" fill="${ink}"/><rect x="82" y="52" width="36" height="36" fill="${dark ? '#16161a' : '#f4f2ee'}"/>`,
    `<path d="M100 28 L142 108 H58 Z" fill="${ink}"/>`,
  ]
  const url = svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160">` +
    marks[(h >>> 5) % marks.length] +
    `<text x="100" y="146" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="20" font-weight="800" letter-spacing="1" fill="${ink}">${text.toUpperCase()}</text>` +
    `</svg>`
  )
  return { url, dark }
}

export function artistArt(name) {
  const h = hashString(name)
  const initials = escapeXml(name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
    `<rect width="200" height="200" fill="hsl(${h % 360},35%,32%)"/>` +
    `<text x="100" y="122" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="64" font-weight="700" fill="rgba(255,255,255,0.8)">${initials}</text>` +
    `</svg>`
  )
}

// [artist, label, [[title, year], ...]]
const CATALOG = [
  ['Marlowe Vance', 'Driftwood Records', [['Low Tide Hymns', 2014], ['Salt & Static', 2017], ['Northbound', 2021]]],
  ['Ines Okafor', 'Copperleaf', [['Gold Hour', 2018], ['Lagos to Lisbon', 2020], ['Small Victories', 2023]]],
  ['Kenji Morita', 'Quiet Signal', [['Platform 9', 2012], ['夜の電車', 2016], ['Paper Lanterns', 2022]]],
  ['Sólveig Dís', 'Norðurljós', [['Hljóð í myrkri', 2015], ['Jökull', 2019]]],
  ['DJ Parallax', 'Subframe', [['Grid Theory', 2011], ['Afterhours Protocol', 2016], ['Signal (Single)', 2024]]],
  ['The Hollow Pines', 'Driftwood Records', [['The Hollow Pines', 2009], ['Campfire Arithmetic', 2013], ['Woodsmoke', 2018]]],
  ['Celeste Arbour', 'Velvet Static', [['Glasshouse', 2019], ['Bloom/Decay', 2022]]],
  ['Tomás Ferreira Quartet', 'Blue Lantern', [['Saudade Sessions', 2008], ['Live at Café Ñandú', 2011], ['Five Bridges', 2017]]],
  ['Nadia Kurt', 'Subframe', [['Concrete Garden', 2017], ['Pressure Systems', 2021]]],
  ['Oak & Ember', 'Copperleaf', [['Hearth', 2016], ['Kindling', 2019], ['Ashfall', 2023]]],
  ['Ruben Achterberg', 'Quiet Signal', [['Polders', 2013], ['Tidal Maps', 2018]]],
  ['Velvet Undertow', 'Velvet Static', [['Undertow', 2010], ['Riptide Lullabies', 2014], ['Sea Glass', 2020]]],
  ['Pharaoh Lumen', 'Blue Lantern', [['Ascension Tones', 1974], ['Karma Garden', 1977], ['Sun Ship Revisited', 2019]]],
  ['Lila Moreau', 'Maison Bleue', [['Rue des Martyrs', 2015], ['Minuit', 2018], ['Les Heures Bleues', 2022]]],
  ['Ghost Orchard', 'Hinterland', [['Orchard', 2012], ['Fallow', 2016]]],
  ['Arlo Feld', 'Hinterland', [['Brightwater', 2019], ['Northbound', 2024]]],
  ['Mira Castell', 'Copperleaf', [['Satellite Hearts', 2016], ['1999', 2020]]],
  ['Static Choir', 'Subframe', [['Choral Noise', 2018], ['Antiphon', 2021]]],
  ['Bertrand Ilunga', 'Kinshasa Sound', [['Rumba Electrique', 2014], ['Fleuve', 2019]]],
  ['Juniper Wren', 'Driftwood Records', [['Feather Weight', 2017], ['Wren Songs', 2020], ['untitled', 2023]]],
  ['Coastal Drift', 'Tideline', [['Shoreline', 2015], ['Offshore', 2018], ['Breakwater', 2021]]],
  ['Hassan Raouf', 'Desert Bloom', [['Oasis Sketches', 2016], ['Mirage', 2020]]],
  ['Pale Monarch', 'Velvet Static', [['Crown of Moths', 2013], ['Regalia', 2017]]],
  ['Eastside Brass Union', 'Blue Lantern', [['Second Line', 2012], ['Parade Season', 2016]]],
  ['Annika Solberg', 'Norðurljós', [['Fjordlight', 2014], ['Winter Ledger', 2019]]],
  ['Neon Cartography', 'Subframe', [['Maps of Light', 2017], ['Night Atlas', 2020], ['Longitude', 2023]]],
  ['Dorothea Kane', 'Maison Bleue', [['Ballads for Empty Rooms', 2011], ['Torch', 2015]]],
  ['The Quiet Hours', 'Tideline', [['Dawn Chorus', 2016], ['...and the Rain', 2019]]],
  ['Malik Osei', 'Copperleaf', [['Accra Nights', 2018], ['Highlife Revival', 2021]]],
  ['Fern Gully Collective', null, [['Undergrowth', 2015], ['Canopy', 2018]]],
  ['Sora Hayashi', 'Quiet Signal', [['Kōyō', 2017], ['Rain Garden', 2021]]],
  ['Grayson Polk', 'Hinterland', [['Dust Bowl Psalms', 2010], ['Prairie Fire', 2014], ['Gravel Roads', 2019]]],
  ['Lumen Drive', 'Subframe', [['Overdrive', 2019], ['Brakelight', 2022]]],
  ['Esperanza Vidal', 'Desert Bloom', [['Cumbia del Sol', 2016], ['Marea', 2020]]],
  ['Hollis & the Weathervanes', 'Driftwood Records', [['Wind Advisory', 2014], ['Barometer', 2018]]],
  ['Orla Brennan', 'Tideline', [['Atlantic Songs', 2013], ['Currach', 2017], ['Low Light', 2022]]],
  ['Pixel Monastery', 'Subframe', [['8-Bit Vespers', 2015], ['Chiptune Chants', 2018]]],
  ['Viktor Halloran Trio', 'Blue Lantern', [['Standards Vol. 1', 2009], ['Standards Vol. 2', 2011], ['Originals', 2015]]],
  ['Sable Rivers', 'Velvet Static', [['Midnight Ferry', 2016], ['Sable', 2019]]],
  ['Wilder Kin', null, [['Wilder Kin', 2020], ['Homegrown', 2022]]],
  ['Cosmo Delgado', 'Kinshasa Sound', [['Interstellar Rumba', 2017], ['Orbit Club', 2021]]],
  ['Agnes Thorne', 'Hinterland', [['Thornfield', 2012], ['Hedgerow', 2016], ['Field Recordings Vol. 1–4', 2020]]],
  ['Midnight Transit Authority', 'Tideline', [['Last Train', 2018], ['Night Bus', 2021]]],
  ['Yusuf Demir', 'Desert Bloom', [['Bosphorus Blue', 2015], ['Anatolia', 2019]]],
  ['Clementine Hart', 'Maison Bleue', [['Sweet Static', 2021], ['Paper Moon', 2024]]],
  ['Basalt', 'Subframe', [['Igneous', 2016], ['Strata', 2020]]],
  ['Priya Raman', 'Desert Bloom', [['Monsoon Letters', 2018], ['Chennai Dusk', 2022]]],
  ['The Lamplighters', 'Hinterland', [['Gaslight', 2011], ['Wick & Wire', 2015]]],
  ['Odile Marchetti', 'Maison Bleue', [['Piano Diaries', 2017], ['Nocturnes for Nobody', 2021]]],
  ['Tundra Radio', 'Norðurljós', [['Permafrost FM', 2019], ['Aurora Static', 2023]]],
  ['Kwame Asante Big Band', 'Blue Lantern', [['Swing Kumasi', 2013], ['Brass Republic', 2018]]],
]

// Spotify-style artist genres, for the built-in Genres view (#260). A few
// artists have none (they aren't filed), some mix sections, and one uses
// genres no store section matches.
const ARTIST_GENRES = {
  'Marlowe Vance': ['indie folk', 'chamber folk'],
  'Ines Okafor': ['afropop', 'neo soul'],
  'Kenji Morita': ['japanese jazz', 'jazz fusion'],
  'Sólveig Dís': ['icelandic indie', 'ambient folk'],
  'DJ Parallax': ['deep house', 'techno'],
  'The Hollow Pines': ['indie folk', 'americana'],
  'Celeste Arbour': ['dream pop', 'art pop'],
  'Tomás Ferreira Quartet': ['contemporary jazz', 'bossa nova'],
  'Nadia Kurt': ['techno', 'minimal techno'],
  'Oak & Ember': ['folk rock', 'americana'],
  'Ruben Achterberg': ['ambient', 'modern classical'],
  'Velvet Undertow': ['shoegaze', 'dream pop', 'noise rock'],
  'Pharaoh Lumen': ['spiritual jazz', 'free jazz'],
  'Lila Moreau': ['chanson', 'french pop'],
  'Ghost Orchard': ['slowcore', 'indie rock'],
  'Arlo Feld': ['singer-songwriter', 'indie folk'],
  'Mira Castell': ['synthpop', 'electropop'],
  'Static Choir': ['experimental', 'drone'],
  'Bertrand Ilunga': ['rumba congolaise', 'soukous'],
  'Juniper Wren': ['indie folk'],
  'Coastal Drift': ['chillwave', 'downtempo'],
  'Hassan Raouf': ['arabic jazz', 'oud'],
  'Pale Monarch': ['post-punk', 'darkwave'],
  'Eastside Brass Union': ['brass band', 'new orleans jazz'],
  'Annika Solberg': ['nordic folk'],
  'Neon Cartography': ['synthwave', 'electronica'],
  'Dorothea Kane': ['vocal jazz', 'torch song'],
  'The Quiet Hours': ['indie pop', 'twee pop'],
  'Malik Osei': ['highlife', 'afrobeat'],
  'Sora Hayashi': ['ambient', 'japanese ambient'],
  'Grayson Polk': ['alt-country', 'americana'],
  'Lumen Drive': ['synthwave'],
  'Esperanza Vidal': ['cumbia', 'latin alternative'],
  'Hollis & the Weathervanes': ['garage rock', 'indie rock'],
  'Orla Brennan': ['celtic folk', 'irish folk'],
  'Pixel Monastery': ['chiptune', '8-bit'],
  'Viktor Halloran Trio': ['jazz piano', 'hard bop'],
  'Sable Rivers': ['neo soul', 'r&b'],
  'Cosmo Delgado': ['rumba', 'latin funk'],
  'Agnes Thorne': ['field recordings', 'british folk'],
  'Midnight Transit Authority': ['post-rock'],
  'Yusuf Demir': ['turkish psych', 'anatolian rock'],
  'Clementine Hart': ['indie pop', 'bedroom pop'],
  'Basalt': ['stoner metal', 'doom metal'],
  'Priya Raman': ['indian classical', 'carnatic'],
  'The Lamplighters': ['indie rock'],
  'Odile Marchetti': ['neoclassical', 'modern classical', 'classical piano'],
  'Tundra Radio': ['ambient', 'drone'],
  'Kwame Asante Big Band': ['big band', 'afro-jazz'],
  'The Extraordinarily Long-Named Midnight Collective Orchestra & Friends': ['jazz', 'big band'],
}

/** Artist name -> genres for every artist in `albums` ([] when unknown). */
export function artistGenresFor(albums) {
  const out = {}
  for (const album of albums) {
    for (const artist of album.artists || []) {
      const name = typeof artist === 'string' ? artist : artist.name
      out[name] = ARTIST_GENRES[name] ?? []
    }
  }
  return out
}

const LONG_ARTIST = 'The Extraordinarily Long-Named Midnight Collective Orchestra & Friends'
const LONG_TITLE = 'Live at the Corner of Fifth and Nowhere: The Complete Unedited 1979 Midnight Sessions (Remastered Deluxe Anniversary Edition)'

const TRACK_WORDS = [
  'Harbor', 'Ember', 'Static', 'Lantern', 'Morning', 'Glass', 'River', 'Signal', 'Velvet', 'North',
  'Paper', 'Echo', 'Satellite', 'Willow', 'Neon', 'Quiet', 'Orbit', 'Cedar', 'Tide', 'Ashes',
  'Golden', 'Midnight', 'Hollow', 'Bloom', 'Atlas', 'Ferry', 'Sparrow', 'Dust', 'Coral', 'Thunder',
]

export function tracksFor(album) {
  const rng = mulberry32(hashString(album.service_id))
  return Array.from({ length: album.total_tracks }, (_, i) => {
    const w1 = TRACK_WORDS[Math.floor(rng() * TRACK_WORDS.length)]
    const w2 = TRACK_WORDS[Math.floor(rng() * TRACK_WORDS.length)]
    const pattern = Math.floor(rng() * 4)
    const name = album.total_tracks === 1
      ? album.name.replace(/ \(Single\)$/, '')
      : [`${w1} ${w2}`, `The ${w1}`, `${w1} (Interlude)`, `${w1} & ${w2}`][pattern]
    const durationMs = (120 + Math.floor(rng() * 330)) * 1000
    return {
      service_id: `${album.service_id}t${String(i + 1).padStart(2, '0')}`,
      track_number: i + 1,
      name,
      duration_ms: durationMs,
      artists: album.artists.map(a => a.name),
    }
  })
}

// Folder (tag) tree. Each node: [name, children]
const FOLDERS = [
  ['Moods', [
    ['Calm', [
      ['Late night', [
        ['Rainy days', [
          ['Headphones only', [
            ['Deep cuts', [
              ['Sunday 3 AM', []],
            ]],
          ]],
        ]],
      ]],
    ]],
    ['Energetic', [['Running', []], ['Cleaning the house', []]]],
  ]],
  ['Genres', [
    ['Electronic', [['Ambient', []], ['Techno', [['Detroit', []]]]]],
    ['Jazz', [['Spiritual jazz', []], ['Big band', []]]],
    ['Folk', []],
    ['World', []],
  ]],
  ['Projects & experiments for the record club I keep meaning to start', []],
  ['Archive', [['2019', []], ['2020', [['Unsorted', []]]]]],
  ['Empty folder', []],
]

const LONG_DESCRIPTION =
  'A slow on-ramp into spiritual jazz: start with the warm, melodic records and work toward the ' +
  'freer, longer pieces. Most of these are best on a quiet evening with nothing else going on. ' +
  'Side notes: the 1974 and 1977 records are the core of the genre for me, and the 2019 revisit ' +
  'is the one to play for friends who think they do not like jazz. Skip around freely — the order ' +
  'is a suggestion, not a rule, and the list will keep changing as I find more.'

// [name, folder paths, album count, description]
const COLLECTIONS = [
  ['Sunday morning coffee', ['Moods/Calm'], 12, 'Slow, warm records for the first hour of the day.'],
  ['3 AM and still awake', ['Moods/Calm/Late night/Rainy days/Headphones only/Deep cuts/Sunday 3 AM'], 9, null],
  ['Rain on the window', ['Moods/Calm/Late night/Rainy days'], 7, null],
  ['Headphone records', ['Moods/Calm/Late night/Rainy days/Headphones only'], 10, null],
  ['Deep cuts nobody asked for', ['Moods/Calm/Late night/Rainy days/Headphones only/Deep cuts'], 6, null],
  ['Late night drive', ['Moods/Calm/Late night'], 11, null],
  ['Run club', ['Moods/Energetic/Running'], 15, null],
  ['Ambient for working', ['Genres/Electronic/Ambient', 'Moods/Calm'], 14, 'Lives in two folders on purpose.'],
  ['Detroit forever', ['Genres/Electronic/Techno/Detroit'], 8, null],
  ['Warehouse', ['Genres/Electronic/Techno'], 11, null],
  ['Spiritual jazz starter pack', ['Genres/Jazz/Spiritual jazz'], 8, LONG_DESCRIPTION],
  ['Jazz I actually listen to', ['Genres/Jazz'], 10, null],
  ['Campfire', ['Genres/Folk'], 7, null],
  ['Around the world', ['Genres/World'], 13, null],
  ['Record club: month one', ['Projects & experiments for the record club I keep meaning to start'], 5, null],
  ['Record club: month two', ['Projects & experiments for the record club I keep meaning to start'], 5, null],
  ['2019 favourites', ['Archive/2019'], 12, null],
  ['2020 favourites', ['Archive/2020'], 12, null],
  ['Wedding playlist ideas', ['Archive'], 3, null],
  ['Dinner party', ['Moods', 'Genres/Jazz'], 9, null],
  ['Everything I love', [], 60, 'The big one.'],
  ['Just one', [], 1, null],
  ['Empty for now', [], 0, null],
  ['A collection with an extremely long name to see how the cards and headers handle wrapping', [], 4, null],
  ['Car', [], 20, null],
  ['Gifts to buy on vinyl', [], 6, null],
  ['Unlistened', [], 18, null],
]

// Rotation levels (#312) for about half the albums, the rest unassigned.
export function seedRotations(albums) {
  const levels = ['core', 'high', 'high', 'low', 'low', 'situational']
  const out = {}
  albums.forEach((album, i) => {
    if (i % 2 === 0) out[album.service_id] = levels[(i / 2) % levels.length]
  })
  return out
}

export function createSeed(now = new Date()) {
  const nowMs = now.getTime()
  const rng = mulberry32(224)
  const { spotifyId, uuid } = makeIds(rng)
  const iso = ms => new Date(ms).toISOString()
  const pick = arr => arr[Math.floor(rng() * arr.length)]

  const artistIds = {}
  const artistRef = name => ({ name, id: (artistIds[name] ||= spotifyId()) })

  function releaseDate(year) {
    const r = rng()
    if (year < 1980 || r < 0.08) return String(year)
    const month = String(1 + Math.floor(rng() * 12)).padStart(2, '0')
    if (r < 0.15) return `${year}-${month}`
    return `${year}-${month}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`
  }

  const albums = []
  function addAlbum({ name, artists, label, year, tracks, addedAt, cover = true }) {
    const album = {
      service_id: spotifyId(),
      name,
      artists: artists.map(artistRef),
      release_date: releaseDate(year),
      total_tracks: tracks ?? 6 + Math.floor(rng() * 9),
      image_url: cover ? coverArt(name, artists[0]) : null,
      added_at: iso(addedAt ?? nowMs - Math.floor(20 + rng() * 2400) * DAY - Math.floor(rng() * DAY)),
      label,
    }
    // Album page fields (#208), derived without rng() so the rest of the
    // seed stays the same.
    album.release_date_precision = ['year', 'month', 'day'][album.release_date.split('-').length - 1]
    album.album_type = album.total_tracks <= 3 ? 'single' : 'album'
    album.copyright = label ? `℗ ${year} ${label}` : null
    albums.push(album)
    return album
  }

  for (const [artist, label, records] of CATALOG) {
    for (const [title, year] of records) {
      addAlbum({
        name: title,
        artists: [artist],
        label,
        year,
        tracks: title.includes('(Single)') ? 1 : title.startsWith('Field Recordings') ? 40 : undefined,
      })
    }
  }

  // Edge cases
  addAlbum({ name: LONG_TITLE, artists: [LONG_ARTIST], label: 'Blue Lantern', year: 1979, tracks: 22 })
  addAlbum({
    name: 'Crossings',
    artists: ['Marlowe Vance', 'Ines Okafor', 'Kenji Morita', 'Sólveig Dís', 'DJ Parallax'],
    label: 'Copperleaf',
    year: 2023,
  })
  addAlbum({ name: 'Basement Tapes (No Cover)', artists: ['Wilder Kin'], label: null, year: 2019, cover: false })
  addAlbum({ name: 'Bootleg', artists: ['Ghost Orchard'], label: null, year: 2011, cover: false })
  addAlbum({ name: 'Split 7"', artists: ['Juniper Wren', 'Oak & Ember'], label: 'Driftwood Records', year: 2018, tracks: 2 })

  // Messy label data for Labels v2 grouping (#210): spelling variants of one
  // label, a co-release, a self-released album, and one-album labels.
  const subframeVariants = ['Subframe', 'Subframe Records', 'SUBFRAME (UK)', 'Subframe Recordings 2019']
  albums.filter(a => a.label === 'Subframe').forEach((a, i) => { a.label = subframeVariants[i % subframeVariants.length] })
  albums.find(a => a.name === 'Five Bridges').label = 'Blue Lantern / Tideline'
  albums.find(a => a.name === 'Homegrown').label = 'Wilder Kin'
  addAlbum({ name: 'Kitchen Table Demos', artists: ['Juniper Wren'], label: 'Kitchen Table Tapes', year: 2016 })
  addAlbum({ name: 'Quarry', artists: ['Basalt'], label: 'Gravel Pit Records', year: 2013 })

  // Recently added: the newest few albums, matching the library changes below.
  const recentlyAdded = albums.slice(-8)
  recentlyAdded.forEach((a, i) => { a.added_at = iso(nowMs - (i * 3 + 1) * DAY - 3600000 * (i + 2)) })
  // Shuffle the library so it isn't grouped by artist.
  for (let i = albums.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[albums[i], albums[j]] = [albums[j], albums[i]]
  }

  // Folders
  const tags = []
  const tagByPath = {}
  function addFolders(nodes, parentId, parentPath) {
    nodes.forEach(([name, children], position) => {
      const id = uuid()
      const path = parentPath ? `${parentPath}/${name}` : name
      tags.push({ id, name, parent_tag_id: parentId, position, created_at: iso(nowMs - 200 * DAY) })
      tagByPath[path] = id
      addFolders(children, id, path)
    })
  }
  addFolders(FOLDERS, null, '')

  // Collections
  const collections = []
  const collectionAlbums = {}
  const collectionTags = []
  const withCover = albums.filter(a => a.image_url)
  COLLECTIONS.forEach(([name, folders, count, description], position) => {
    const id = uuid()
    const created = nowMs - Math.floor(30 + rng() * 500) * DAY
    collections.push({
      id,
      name,
      description,
      cover_album_id: null,
      position,
      created_at: iso(created),
      updated_at: iso(created),
    })
    const pool = [...(name === 'Unlistened' ? albums : withCover)]
    const ids = []
    while (ids.length < count && pool.length) {
      ids.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].service_id)
    }
    collectionAlbums[id] = ids
    for (const path of folders) collectionTags.push({ collection_id: id, tag_id: tagByPath[path] })
  })

  // Play history: favourites get played more, so stats have a clear top 10.
  const favourites = albums.slice(0, 14)
  const playHistory = []
  for (let day = 0; day < 30; day++) {
    if (rng() < 0.15) continue // some quiet days
    const plays = 1 + Math.floor(rng() * 5)
    for (let p = 0; p < plays; p++) {
      const album = rng() < 0.6 ? pick(favourites) : pick(albums)
      playHistory.push({ album_id: album.service_id, played_at: iso(nowMs - day * DAY - Math.floor(rng() * 16) * 3600000 - 600000) })
    }
  }
  for (let i = 0; i < 60; i++) {
    playHistory.push({ album_id: pick(albums).service_id, played_at: iso(nowMs - (61 + Math.floor(rng() * 300)) * DAY) })
  }
  playHistory.sort((a, b) => (a.played_at < b.played_at ? 1 : -1))

  // Library changes: albums added recently, some removed, one bounced
  // (removed and then added back).
  const removedAlbums = [
    ['Overplayed Summer Hits', 'Various Artists', 'Tideline', 2022],
    ['Gym Mix 2021', 'Lumen Drive', 'Subframe', 2021],
    ['Christmas at the Cabin', 'The Hollow Pines', 'Driftwood Records', 2017],
  ].map(([name, artist, label, year]) => ({
    service_id: spotifyId(),
    name,
    artists: [artistRef(artist)],
    release_date: String(year),
    total_tracks: 10,
    image_url: coverArt(name, artist),
    added_at: iso(nowMs - 400 * DAY),
    label,
  }))
  const bounced = recentlyAdded[2]
  const libraryChanges = [
    { changed_at: iso(nowMs - 1 * DAY - 7200000), added_ids: [recentlyAdded[0].service_id], removed_ids: [] },
    { changed_at: iso(nowMs - 4 * DAY), added_ids: [recentlyAdded[1].service_id, bounced.service_id], removed_ids: [removedAlbums[0].service_id] },
    { changed_at: iso(nowMs - 9 * DAY), added_ids: [], removed_ids: [bounced.service_id, removedAlbums[1].service_id] },
    { changed_at: iso(nowMs - 12 * DAY), added_ids: recentlyAdded.slice(3, 6).map(a => a.service_id), removed_ids: [] },
    { changed_at: iso(nowMs - 21 * DAY), added_ids: [bounced.service_id, recentlyAdded[6].service_id], removed_ids: [removedAlbums[2].service_id] },
  ]

  const artistImages = {}
  for (const name of Object.keys(artistIds)) {
    // A few artists have no image, to exercise the fallback.
    if (hashString(name) % 9 !== 0) artistImages[name] = artistArt(name)
  }

  const devices = [
    { id: 'demo-macbook', name: 'Demo MacBook Pro', type: 'Computer' },
    { id: 'demo-iphone', name: 'Demo iPhone', type: 'Smartphone' },
    { id: 'demo-tv', name: 'Living Room TV', type: 'TV' },
    { id: 'demo-speaker', name: 'Kitchen Speaker (restricted)', type: 'Speaker', restricted: true },
  ]

  const nowPlaying = favourites[0]
  const playback = {
    album_id: nowPlaying.service_id,
    track_index: Math.min(2, nowPlaying.total_tracks - 1),
    is_playing: true,
    position_ms: 64000,
    updated_at: nowMs,
    device_id: 'demo-macbook',
    volume_percent: 62,
  }

  return {
    albums,
    removedAlbums,
    tags,
    collections,
    collectionAlbums,
    collectionTags,
    playHistory,
    libraryChanges,
    artistImages,
    labelAliases: { hinterland: 'Hinterland Sound' },
    rotations: seedRotations(albums),
    devices,
    playback,
  }
}
