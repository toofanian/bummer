// BottomTabBar.jsx

// Equal-width icons with small plain labels (#263): Home, Library, Digest.
// Tags live in the Library filter.
const TABS = [
  { id: 'home', label: 'Home', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
    </svg>
  )},
  { id: 'library', label: 'Library', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4v16M9.5 4v16M14 4v16M17.5 4.5l3.5 15" />
    </svg>
  )},
  { id: 'digest', label: 'Digest', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  )},
]

export default function BottomTabBar({ activeTab, onTabChange, syncing }) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-[200] grid grid-cols-3 items-stretch bg-bar border-t border-border pb-[env(safe-area-inset-bottom,0px)]"
         style={{ height: `calc(50px + env(safe-area-inset-bottom, 0px))` }}
    >
      {TABS.map(tab => (
        <button
          key={tab.id}
          aria-label={tab.label}
          onClick={() => onTabChange(tab.id)}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-0 bg-transparent border-none p-0 rounded-none transition-colors duration-75 hover:bg-transparent active:opacity-70 ${
            activeTab === tab.id ? 'text-accent' : 'text-text-dim'
          }`}
        >
          {tab.icon}
          <span className={`text-[10px] leading-none font-medium${tab.id === 'library' && syncing ? ' animate-pulse' : ''}`}>{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}
