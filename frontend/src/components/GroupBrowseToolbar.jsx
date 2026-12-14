import { ViewToggle } from './ViewToggle'
import { GROUP_SORTS } from '../lib/libraryGroups'

// Sort labels styled like TabBar and the Added | Played switch: mono caps,
// dim when idle, accent underline when active.
const SORT_CLASS = 'tap-target px-0 py-0.5 bg-transparent border-0 border-b-2 rounded-none cursor-pointer ' +
  'font-mono text-xs font-bold tracking-wider uppercase whitespace-nowrap transition-colors duration-200 hover:bg-transparent'
const SORT_ACTIVE = 'text-text border-accent'
const SORT_IDLE = 'text-text-dim border-transparent hover:text-text'

// Toolbar for the grouped Library views (Labels, Artists): sort labels (`sorts`,
// all of GROUP_SORTS by default), and when their handlers are given, the
// single-album toggle and list/grid toggle.
export default function GroupBrowseToolbar({
  noun,
  sorts = GROUP_SORTS,
  sort,
  onSortChange,
  singletons,
  onSingletonsChange,
  singletonsLabel,
  viewMode,
  onViewModeChange,
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 border-b border-border text-xs text-text-dim">
      <div
        role="group"
        aria-label={`Sort ${noun}`}
        className="flex items-center gap-5 min-h-8 max-md:min-h-11 overflow-x-auto min-w-0 max-sm:w-full max-sm:justify-between"
      >
        {sorts.map(o => (
          <button
            key={o.value}
            type="button"
            title={o.title}
            aria-pressed={sort === o.value}
            className={`${SORT_CLASS} ${sort === o.value ? SORT_ACTIVE : SORT_IDLE}`}
            onClick={() => onSortChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {onSingletonsChange && (
        <label className="tap-target flex items-center gap-1.5 cursor-pointer min-w-0">
          <input
            type="checkbox"
            checked={singletons}
            onChange={e => onSingletonsChange(e.target.checked)}
          />
          <span className="truncate">{singletonsLabel}</span>
        </label>
      )}
      {onViewModeChange && (
        <div className="ml-auto">
          <ViewToggle value={viewMode} onChange={onViewModeChange} label={`${noun[0].toUpperCase()}${noun.slice(1)} view mode`} />
        </div>
      )}
    </div>
  )
}
