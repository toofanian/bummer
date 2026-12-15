export default function TabBar({ tabs, activeTab, onTabChange, ariaLabel }) {
  return (
    <div className="flex border-b border-border flex-shrink-0" role="tablist" aria-label={ariaLabel}>
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`tab-underline flex-1 min-w-0 min-h-11 px-1 py-3 whitespace-nowrap text-[15px] font-normal font-display tracking-[0.08em] uppercase leading-none transition-all duration-200 bg-transparent border-none cursor-pointer ${
            activeTab === tab.id ? 'text-text' : 'text-text-dim'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
