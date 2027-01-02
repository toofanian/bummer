import spotifyLogo from '../assets/spotify-full-logo-green.svg'

// Spotify content carries the Spotify logo and a link back to it on Spotify
// (#511): Spotify Developer Policy II (Attribution) and the design guidelines
// (full logo, link text "Listen on Spotify").
export default function SpotifyAttribution({ url, className = '' }) {
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="listen-on-spotify"
      className={`inline-flex items-center gap-2 min-h-9 text-xs font-semibold uppercase tracking-[0.08em] text-text-dim no-underline hover:text-text ${className}`}
    >
      {'Listen on '}
      <img src={spotifyLogo} alt="Spotify" width="80" height="22" className="block h-[22px] w-auto" />
    </a>
  )
}
