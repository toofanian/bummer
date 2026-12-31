// Placeholder shapes shown while something loads (#314), in place of
// "Loading..." text. They pulse gently in the surface grey.

const block = 'bg-surface-2 animate-pulse'

// A grid of square cover tiles, like Home's album grid.
export function CoverGridSkeleton({ count = 12, className = 'grid grid-cols-3 gap-1 p-2', testId, style }) {
  return (
    <div data-testid={testId} role="status" aria-label="Loading" className={className} style={style}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`aspect-square rounded-[3px] ${block}`} style={{ animationDelay: `${(i % 6) * 80}ms` }} />
      ))}
    </div>
  )
}

// List rows: a small cover and two lines of text.
export function RowsSkeleton({ count = 8, cover = 36, className = 'px-4 py-3 flex flex-col gap-3', testId }) {
  return (
    <div data-testid={testId} role="status" aria-label="Loading" className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3" style={{ animationDelay: `${(i % 6) * 80}ms` }}>
          <div className={`flex-shrink-0 rounded-[3px] ${block}`} style={{ width: cover, height: cover }} />
          <div className="flex-1 flex flex-col gap-1.5">
            <div className={`h-3 rounded-full w-[55%] ${block}`} />
            <div className={`h-2.5 rounded-full w-[35%] ${block}`} />
          </div>
        </div>
      ))}
    </div>
  )
}

// Track rows: a number and a title line, for track lists still loading.
export function TrackRowsSkeleton({ count = 6, className = 'flex flex-col', testId = 'tracks-loading' }) {
  return (
    <div data-testid={testId} role="status" aria-label="Loading tracks" className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 h-11">
          <div className={`w-4 h-2.5 rounded-full ${block}`} />
          <div className={`h-3 rounded-full ${block}`} style={{ width: `${45 + ((i * 17) % 35)}%` }} />
        </div>
      ))}
    </div>
  )
}
