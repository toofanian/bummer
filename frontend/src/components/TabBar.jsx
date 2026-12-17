// One underline that slides between the tabs. Under a paged TabStack the
// pager sets --tab-pos on their shared parent as it scrolls (a fractional tab
// index), so the underline moves with the finger during a swipe (#326).
// Without it, it sits under the open tab.
export default function TabBar({ tabs, activeTab, onTabChange, ariaLabel }) {
  const index = Math.max(0, tabs.findIndex(tab => tab.id === activeTab))
  return (
    <div className="relative flex border-b border-border flex-shrink-0" role="tablist" aria-label={ariaLabel}>
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`flex-1 min-w-0 min-h-11 px-1 py-3 whitespace-nowrap text-[15px] font-display uppercase tracking-[0.03em] leading-none transition-colors duration-200 bg-transparent border-none cursor-pointer ${
            activeTab === tab.id ? 'text-text' : 'text-text-dim'
          }`}
        >
          {tab.label}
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
