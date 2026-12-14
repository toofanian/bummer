// Small equalizer pill shown on top of the playing album's cover (#220).
// The cover stays visible; the badge sits in a corner with its own backdrop
// so it reads on any art. When paused the bars stop instead of disappearing.
export default function NowPlayingBadge({ paused = false, className = '' }) {
  return (
    <span
      role="img"
      aria-label={paused ? 'Paused' : 'Now playing'}
      className={`now-playing-badge${paused ? ' is-paused' : ''}${className ? ` ${className}` : ''}`}
    >
      <span className="now-playing-indicator">
        <span className="eq-bar"></span>
        <span className="eq-bar"></span>
        <span className="eq-bar"></span>
      </span>
    </span>
  )
}
