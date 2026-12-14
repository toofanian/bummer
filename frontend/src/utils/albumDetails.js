// Formatting helpers for the album details sheet.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Spotify release dates come as "YYYY", "YYYY-MM" or "YYYY-MM-DD", with
// release_date_precision saying which. Older cached albums lack the
// precision, so fall back to the string's shape.
export function formatReleaseDate(date, precision) {
  if (!date) return null
  const [year, month, day] = date.split('-')
  const p = precision || (day ? 'day' : month ? 'month' : 'year')
  if (p === 'year' || !month) return year
  const monthName = MONTHS[Number(month) - 1]
  if (p === 'month' || !day) return `${monthName} ${year}`
  return `${monthName} ${Number(day)}, ${year}`
}

const ALBUM_TYPES = {
  album: 'Album',
  // Spotify reports EPs as singles.
  single: 'Single / EP',
  compilation: 'Compilation',
}

export function formatAlbumType(type) {
  if (!type) return null
  return ALBUM_TYPES[type] || type
}

export function totalDurationMs(tracks) {
  if (!tracks) return 0
  return tracks.reduce((sum, t) => sum + (t.duration_ms || 0), 0)
}

export function formatTotalLength(ms) {
  if (!ms) return null
  const totalMinutes = Math.max(1, Math.round(ms / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours ? `${hours} hr ${minutes} min` : `${minutes} min`
}
