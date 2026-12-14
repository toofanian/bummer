// Collections tab switch (#260): your own collections, or the built-in
// record-store sections of your library. Desktop pill style, like the
// Library's Albums/Artists/Labels switch.
export const COLLECTIONS_VIEWS = [
  { id: 'yours', label: 'Yours' },
  { id: 'genres', label: 'Genres' },
  { id: 'decades', label: 'Decades' },
]

export default function CollectionsViewToggle({ activeView, onViewChange }) {
  return (
    <div role="tablist" aria-label="Collections view" className="inline-flex bg-surface-2 rounded-full p-0.5 gap-0.5">
      {COLLECTIONS_VIEWS.map(tab => (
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
