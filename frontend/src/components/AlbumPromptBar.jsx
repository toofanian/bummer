import { useState, useEffect } from 'react'
import AlbumPromptRow from './AlbumPromptRow'
import CollectionPicker from './CollectionPicker'
import { apiFetch } from '../api'

const SOURCES = [
  { value: 'added', label: 'Added' },
  { value: 'played', label: 'Played' },
]

// Both segments always visible; the active one is inverted. App tokens (not
// shadcn muted) keep contrast under prefers-color-scheme dark (#154).
const SEGMENT_CLASS = 'min-h-11 px-2.5 text-xs cursor-pointer'
const SEGMENT_ACTIVE = 'bg-text text-bg font-semibold'
const SEGMENT_IDLE = 'bg-transparent text-text-dim hover:bg-surface-2 hover:text-text'

export default function AlbumPromptBar({ albumCollectionMap, collections, session, onBulkAdd, onCreate }) {
  const [recentlyAdded, setRecentlyAdded] = useState([])
  const [recentlyPlayed, setRecentlyPlayed] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [source, setSource] = useState('added') // 'added' | 'played'

  useEffect(() => {
    apiFetch('/home', {}, session)
      .then(r => r.json())
      .then(data => {
        setRecentlyAdded(data.recently_added ?? [])
        setRecentlyPlayed(data.recently_played ?? [])
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [session])

  function handleToggleSelect(serviceId) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(serviceId)) {
        next.delete(serviceId)
      } else {
        next.add(serviceId)
      }
      return next
    })
  }

  async function handleBulkAdd(collectionId) {
    const ids = [...selectedIds]
    await onBulkAdd(collectionId, ids)
    setSelectedIds(new Set())
    setPickerOpen(false)
  }

  if (!loaded) return null
  if (recentlyAdded.length === 0 && recentlyPlayed.length === 0) return null

  const albums = source === 'added' ? recentlyAdded : recentlyPlayed
  return (
    <div data-testid="album-prompt-bar" className="relative border-t border-border bg-surface flex items-center flex-shrink-0">
      {selectedIds.size > 0 && (
        <div className="absolute left-1/2 -translate-x-1/2 -top-12 z-10">
          <button
            className="px-4 py-1.5 text-sm font-medium bg-text text-bg rounded-full shadow-lg"
            aria-label="Add to Collection"
            onClick={() => setPickerOpen(true)}
          >
            Add to Collection
          </button>
        </div>
      )}

      <div className="pl-2 flex-shrink-0">
        <div
          role="group"
          aria-label="Recent albums"
          className="inline-flex rounded-lg border border-border overflow-hidden"
        >
          {SOURCES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={source === value}
              onClick={() => setSource(value)}
              className={`${SEGMENT_CLASS} ${source === value ? SEGMENT_ACTIVE : SEGMENT_IDLE}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <AlbumPromptRow
          albums={albums}
          albumCollectionMap={albumCollectionMap}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
        />
      </div>

      {pickerOpen && (
        <CollectionPicker
          albumIds={[...selectedIds]}
          collections={collections}
          albumCollectionMap={albumCollectionMap}
          onBulkAdd={handleBulkAdd}
          onCreate={onCreate}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}
