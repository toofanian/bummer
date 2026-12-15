function countSuffix(count) {
  return count != null ? ` (${count})` : ''
}

export default function LibraryViewToggle({ activeView, onViewChange, albumCount, artistCount, labelCount }) {
  const tabs = [
    { id: 'albums', label: `Albums (${albumCount})` },
    { id: 'artists', label: `Artists${countSuffix(artistCount)}` },
    { id: 'labels', label: `Labels${countSuffix(labelCount)}` },
  ]
  return (
    <div role="tablist" className="inline-flex items-center gap-1 ml-1">
      {tabs.map(tab => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={activeView === tab.id}
          className={`px-2 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-none bg-transparent hover:bg-transparent transition-colors duration-150 border-none cursor-pointer ${
            activeView === tab.id ? 'text-text underline decoration-accent decoration-2 underline-offset-[5px]' : 'text-text-dim hover:text-text'
          }`}
          onClick={() => onViewChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
