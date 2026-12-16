// Matching Spotify's playback state to the library (#220, #308).
//
// Spotify relinks a track for the user's market: the playing item can be
// another release of the same track, with a different track id and album id.
// The original track id stays in linked_from, and context_uri names the album
// that was played, so both are checked before falling back to names.

/** The library album that is playing, or undefined. */
export function findNowPlayingAlbum(albums, playback) {
  const track = playback?.track
  if (!track) return undefined
  const byId = track.album_service_id && albums.find(a => a.service_id === track.album_service_id)
  if (byId) return byId
  const context = playback.context_uri
  if (context?.startsWith('spotify:album:')) {
    const contextId = context.slice('spotify:album:'.length)
    const byContext = albums.find(a => a.service_id === contextId)
    if (byContext) return byContext
  }
  // Older backend responses without album_service_id
  if (!track.album_service_id) return albums.find(a => a.name === track.album)
  return undefined
}

/** Whether an album track (from /albums/{id}/tracks) is the playing track. */
export function isPlayingTrack(track, playingTrack) {
  if (!playingTrack) return false
  const id = track.service_id
  if (id && (id === playingTrack.service_id || id === playingTrack.linked_from_service_id)) return true
  return playingTrack.name != null && track.name === playingTrack.name
}
