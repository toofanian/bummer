// What shows where an album has no cover art (#314): a grey square with a
// small record mark, and the album name on larger tiles, instead of a blank
// grey box (or nothing at all, which knocked rows out of line).
export default function NoCover({ name, className = '', showName = false }) {
  return (
    <div data-testid="no-cover" className={`relative bg-surface-2 flex items-center justify-center text-text-dim overflow-hidden ${className}`}>
      <svg viewBox="0 0 24 24" className="w-[38%] max-w-14 h-auto opacity-60" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="0.6" fill="currentColor" />
      </svg>
      {showName && name && (
        <span className="absolute left-2 right-2 bottom-1.5 text-[11px] font-semibold leading-tight text-text truncate">{name}</span>
      )}
    </div>
  )
}
