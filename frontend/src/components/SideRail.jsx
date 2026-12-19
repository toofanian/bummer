// SideRail.jsx
//
// Desktop navigation (#281): a slim rail down the left edge, in place of the
// old top bar. Same icons and plain labels as the phone's bottom bar; Settings
// sits at the bottom.

import { memo } from 'react'
import { DigestIcon, HomeIcon, LibraryIcon, SettingsIcon, TagIcon } from './icons'

const TOP = [
  { id: 'home', label: 'Home', icon: <HomeIcon size={20} /> },
  { id: 'library', label: 'Library', icon: <LibraryIcon size={20} /> },
  { id: 'tags', label: 'Tags', icon: <TagIcon size={20} /> },
  { id: 'digest', label: 'Digest', icon: <DigestIcon size={20} /> },
]
const SETTINGS = { id: 'settings', label: 'Settings', icon: <SettingsIcon size={20} /> }

function SideRail({ active, onChange, syncing = false }) {
  const item = ({ id, label, icon }) => {
    const on = active === id
    return (
      <button
        key={id}
        type="button"
        aria-label={label}
        data-tour={`nav-${id}`}
        aria-current={on ? 'page' : undefined}
        title={label}
        onClick={() => onChange(id)}
        className={`w-12 h-12 flex flex-col items-center justify-center gap-1 p-0 bg-transparent border-none rounded transition-colors duration-150 hover:bg-hover ${
          on ? 'text-accent' : 'text-text-dim hover:text-text'
        }`}
      >
        {icon}
        <span className={`text-[9px] leading-none font-medium${id === 'library' && syncing ? ' animate-pulse' : ''}`}>{label}</span>
      </button>
    )
  }
  return (
    <nav aria-label="Main" className="w-14 flex-shrink-0 flex flex-col items-center gap-1 pt-3 pb-24 bg-bar border-r border-border">
      {TOP.map(item)}
      <div className="flex-1" />
      {item(SETTINGS)}
    </nav>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(SideRail)
