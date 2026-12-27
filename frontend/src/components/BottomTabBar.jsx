// BottomTabBar.jsx

import { memo } from 'react'
import { DigestIcon, HomeIcon, LibraryIcon, SettingsIcon, TagIcon } from './icons'

// Equal-width icons with small plain labels (#263): Home, Library, Tags
// (#354), Digest, Settings. There is no top bar (#281), so Settings lives here.
const TABS = [
  { id: 'home', label: 'Home', icon: <HomeIcon /> },
  { id: 'library', label: 'Library', icon: <LibraryIcon /> },
  { id: 'tags', label: 'Tags', icon: <TagIcon size={22} /> },
  { id: 'digest', label: 'Digest', icon: <DigestIcon /> },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon /> },
]

function BottomTabBar({ activeTab, onTabChange, syncing }) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-[200] grid grid-cols-5 items-stretch bg-bar border-t border-border pb-[var(--tab-bar-inset)]"
         style={{ height: `calc(50px + var(--tab-bar-inset))` }}
    >
      {TABS.map(({ id, label, icon }) => (
        <button
          key={id}
          aria-label={label}
          data-tour={`nav-${id}`}
          onClick={() => onTabChange(id)}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-0 bg-transparent border-none p-0 rounded-none transition-colors duration-75 hover:bg-transparent active:opacity-70 ${
            activeTab === id ? 'text-accent' : 'text-text-dim'
          }`}
        >
          {icon}
          <span className={`text-[10px] leading-none font-medium${id === 'library' && syncing ? ' animate-pulse' : ''}`}>{label}</span>
        </button>
      ))}
    </nav>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(BottomTabBar)
