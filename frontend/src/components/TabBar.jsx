export default function TabBar({ tabs, activeTab, onTabChange }) {
  return (
    <div className="flex border-b border-border flex-shrink-0" role="tablist">
      {tabs.map(tab => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={activeTab === tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`tab-underline flex-1 py-3 whitespace-nowrap text-sm font-bold font-mono tracking-wider uppercase transition-all duration-200 bg-transparent border-none cursor-pointer ${
            activeTab === tab.id ? 'text-text' : 'text-text-dim'
          }`}
        >
          {tab.label}
          {tab.count != null && (
            <sup data-testid="tab-count" className="ml-0.5 text-[10px] font-normal tracking-normal text-text-dim">{tab.count}</sup>
          )}
        </button>
      ))}
    </div>
  )
}
