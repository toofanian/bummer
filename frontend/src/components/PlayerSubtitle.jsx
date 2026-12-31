import { playerLines } from '../lib/playerTitles'

// The line under a player's album title: "track · artist" (one line, cut
// with an ellipsis). Pass the classes for size and colour.
export default function PlayerSubtitle({ track, className = '' }) {
  const { track: name, artists } = playerLines(track)
  return (
    <span data-player-subtitle className={`truncate ${className}`}>
      {name && <span>{name}</span>}
      {name && artists && <span aria-hidden="true"> · </span>}
      {artists && <span>{artists}</span>}
    </span>
  )
}
