import spotifyLogo from '../assets/spotify-full-logo-green.svg'

// A connected streaming service's logo (#493). Spotify's design guidelines:
// the full logo (icon + wordmark), green only on black or white, otherwise
// one colour: white on dark, black on light. Settings tiles aren't black or
// white, so the logo's shape is used as a mask filled with the text colour.
// Never narrower than 70px. Clear space around it is half the icon's height.
// Add a service here when Bummer supports another one.
const LOGOS = {
  spotify: { name: 'Spotify', src: spotifyLogo, ratio: 823.46 / 225.25 },
}

export default function ServiceLogo({ service, width = 84 }) {
  const logo = LOGOS[service]
  if (!logo) return null
  const height = width / logo.ratio
  const mask = `url("${logo.src}") center / contain no-repeat`
  return (
    <span
      role="img"
      aria-label={logo.name}
      className="block flex-shrink-0 bg-text [@media(prefers-color-scheme:light)]:bg-black [@media(prefers-color-scheme:dark)]:bg-white"
      style={{
        width: `${width}px`,
        height: `${height}px`,
        margin: `${height / 4}px 0`,
        mask,
        WebkitMask: mask,
      }}
    />
  )
}
