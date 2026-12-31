/** The album's artists as one line; Home data gives them as { name }. */
export function artistNames(album) {
  return (album?.artists ?? []).map(a => (typeof a === 'string' ? a : a?.name)).filter(Boolean).join(', ')
}

/** A bottom sheet's floating subject (#348) for an album: cover, title, artists. */
export function albumSubject(album, subtitle = artistNames(album)) {
  if (!album) return null
  return { image: album.image_url ?? null, title: album.name, subtitle }
}
