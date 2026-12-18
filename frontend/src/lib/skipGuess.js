// Spotify takes a moment to report a skip, so the player guesses the new
// track from the album's track list and shows it at once, in step with the
// cover's spin (#344). The next poll confirms or corrects it.
// - next: the following track, from its start
// - previous: Spotify restarts the track if more than ~3 s has played,
//   otherwise goes to the track before
// Returns the fields to lay over the playing track, or null for no guess
// (end of the album, unknown track, no track list yet).
const RESTART_AFTER_MS = 3_000

export function skipGuess(tracks, current, delta) {
  if (!Array.isArray(tracks) || !current) return null
  if (delta < 0 && (current.progress_ms ?? 0) > RESTART_AFTER_MS) return { progress_ms: 0 }
  let i = tracks.findIndex(t => t.service_id && t.service_id === current.service_id)
  if (i < 0) i = tracks.findIndex(t => t.name === current.name)
  const t = i < 0 ? null : tracks[i + delta]
  if (!t) return null
  return { service_id: t.service_id, name: t.name, duration_ms: t.duration_ms, artists: t.artists, progress_ms: 0 }
}
