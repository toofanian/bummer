import { albumArtProps } from '../lib/albumArt'

// Round artist photo, or the artist's initial when there is no photo.
export default function ArtistProfileImage({ name, imageUrl, size = 40 }) {
  if (imageUrl) {
    return (
      <img
        {...albumArtProps(imageUrl, size)}
        loading="lazy"
        decoding="async"
        alt={name}
        className="rounded-full object-cover flex-shrink-0"
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <div
      className="rounded-full bg-surface-2 flex items-center justify-center text-text-dim font-semibold flex-shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}
