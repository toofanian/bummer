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
    <div role="tablist" className="inline-flex bg-surface-2 rounded-full p-0.5 gap-0.5">
      {tabs.map(tab => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={activeView === tab.id}
          className={`px-3 py-1 text-xs font-medium rounded-full transition-colors duration-150 border-none cursor-pointer ${
            activeView === tab.id ? 'bg-surface text-text' : 'bg-transparent text-text-dim hover:text-text'
          }`}
          onClick={() => onViewChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
