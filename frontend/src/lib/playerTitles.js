// What every player shows (Alex, Dec 27): the album as the big title, and
// "track · artist" under it. Without an album name, the track is the title.
export function playerLines(track) {
  const artists = (track?.artists ?? []).join(', ')
  if (!track) return { title: null, track: null, artists }
  return track.album
    ? { title: track.album, track: track.name ?? null, artists }
    : { title: track.name ?? null, track: null, artists }
}
