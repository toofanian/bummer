// The album every new account starts with (#397), as the server saves it
// (backend/starter_album.py). The demo's new account gets the same.
export const STARTER_MBID = '9162580e-5df4-32de-80cc-f45a8d8a9b1d'
export const STARTER_KEY = `mb:${STARTER_MBID}`

export function starterAlbum(addedAt) {
  return {
    service_id: STARTER_KEY,
    name: 'Abbey Road',
    artists: [{ id: 'mb:b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d', name: 'The Beatles' }],
    release_date: '1969-09-26',
    release_date_precision: 'day',
    total_tracks: 17,
    image_url: `https://coverartarchive.org/release-group/${STARTER_MBID}/front-500`,
    album_type: 'album',
    label: 'Apple Records',
    genres: ['rock', 'pop'],
    source: 'musicbrainz',
    spotify_id: '0ETFjACtuP2ADo6LFhL6HN',
    starter: true,
    added_at: addedAt,
  }
}
