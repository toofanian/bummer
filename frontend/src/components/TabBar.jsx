import { scrollTabToTop } from '../lib/scrollToTop'

// One underline that slides between the tabs. Under a paged TabStack the
// pager sets --tab-pos on their shared parent as it scrolls (a fractional tab
// index), so the underline moves with the finger during a swipe (#326).
// Without it, it sits under the open tab. The labels follow it too: each
// one is as bright as the pager is close to it (1 on its page, 0 a page or
// more away), so the highlight fades from one tab to the next with the swipe
// (#350). Only the colour changes, so nothing moves.
// Bright for the tab under the pager, dim a page or more away, mixed between.
// A tab with a count (the Library filter's tabs that filter, #439) is amber
// throughout: full near the pager, softer a page away.
function labelColor(i, index, marked) {
  const pos = `var(--tab-pos, ${index})`
  const near = `clamp(0, 1 - max(${pos} - ${i}, ${i} - ${pos}), 1)`
  if (marked) return `color-mix(in srgb, var(--color-accent) calc(55% + ${near} * 45%), var(--color-text-dim))`
  return `color-mix(in srgb, var(--color-text) calc(${near} * 100%), var(--color-text-dim))`
}

export default function TabBar({ tabs, activeTab, onTabChange, ariaLabel, tour }) {
  const index = Math.max(0, tabs.findIndex(tab => tab.id === activeTab))
  return (
    <div className="relative flex border-b border-border flex-shrink-0" role="tablist" aria-label={ariaLabel} data-tour={tour}>
      {tabs.map((tab, i) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          onClick={e => {
            // Tapped again while open: back to the top of its list (#343).
            if (tab.id === activeTab) scrollTabToTop(e.currentTarget, tab.id)
            onTabChange(tab.id)
          }}
          className="flex-1 min-w-0 min-h-11 px-1 py-3 whitespace-nowrap text-[15px] font-display uppercase tracking-[0.03em] leading-none bg-transparent border-none cursor-pointer"
          style={{ color: labelColor(i, index, tab.count > 0) }}
        >
          {tab.count > 0 ? `${tab.label} (${tab.count})` : tab.label}
        </button>
      ))}
      <span
        aria-hidden="true"
        data-testid="tab-indicator"
        className="absolute bottom-0 left-0 h-[2px] bg-accent pointer-events-none"
        style={{ width: `${100 / tabs.length}%`, transform: `translateX(calc(var(--tab-pos, ${index}) * 100%))` }}
      />
    </div>
  )
}
