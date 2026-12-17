/** A bottom sheet's floating subject (#348) for an album: cover, title, artists. */
export function albumSubject(album, subtitle = (album?.artists ?? []).join(', ')) {
  if (!album) return null
  return { image: album.image_url ?? null, title: album.name, subtitle }
}
