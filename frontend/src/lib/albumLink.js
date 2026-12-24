import { notify } from '../notices'

/**
 * The link to an album's page on its streaming service (#393). Every album
 * comes from Spotify today; when another service arrives, its link goes here.
 */
export function albumLink(album) {
  const id = album?.service_id
  return id ? `https://open.spotify.com/album/${id}` : null
}

/**
 * Copies the album's link to the clipboard. It works quietly (the button shows
 * it); only a failure gets a notice, or it would look like nothing happened.
 * Resolves true when copied. Call it from the click itself: Safari only lets a
 * page write the clipboard during one.
 */
export async function copyAlbumLink(album) {
  const link = albumLink(album)
  try {
    if (!link || !navigator.clipboard?.writeText) throw new Error('no clipboard')
    await navigator.clipboard.writeText(link)
    return true
  } catch {
    notify("Couldn't copy link", { key: 'copy-link' })
    return false
  }
}
