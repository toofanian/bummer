import { useLiveProgress } from '../../hooks/useLiveProgress'

// A thin amber line showing how far the track has played, ticking on its own
// between polls (#317). Used by the docked mini player (top edge) and the
// Now Playing compact top bar (bottom edge), so the two stay in step.
export default function ProgressLine({ progressMs: snapshotMs, durationMs, playing, at, className = '', ...rest }) {
  const progressMs = useLiveProgress({ progressMs: snapshotMs, durationMs, playing, at })
  return (
    <div
      aria-hidden="true"
      className={`absolute left-0 h-0.5 bg-accent ${className}`}
      style={{ width: `${Math.min(100, ((progressMs || 0) / durationMs) * 100)}%` }}
      {...rest}
    />
  )
}
