import { ViewToggle } from './ViewToggle'
import { GROUP_SORTS } from '../lib/libraryGroups'

// Toolbar for the grouped Library views (Labels, Artists): sort menu,
// single-album toggle and list/grid toggle.
export default function GroupBrowseToolbar({
  noun,
  sort,
  onSortChange,
  singletons,
  onSingletonsChange,
  singletonsLabel,
  viewMode,
  onViewModeChange,
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2 border-b border-border text-xs text-text-dim">
      <select
        aria-label={`Sort ${noun}`}
        className="bg-surface-2 text-text border border-border rounded px-2 py-1 text-xs"
        value={sort}
        onChange={e => onSortChange(e.target.value)}
      >
        {GROUP_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <label className="flex items-center gap-1.5 cursor-pointer min-w-0">
        <input
          type="checkbox"
          checked={singletons}
          onChange={e => onSingletonsChange(e.target.checked)}
        />
        <span className="truncate">{singletonsLabel}</span>
      </label>
      <div className="ml-auto">
        <ViewToggle value={viewMode} onChange={onViewModeChange} label={`${noun[0].toUpperCase()}${noun.slice(1)} view mode`} />
      </div>
    </div>
  )
}
