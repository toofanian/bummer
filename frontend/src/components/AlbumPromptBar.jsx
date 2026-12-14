import { useState, useEffect } from 'react'
import AlbumPromptRow from './AlbumPromptRow'
import CollectionPicker from './CollectionPicker'
import { apiFetch } from '../api'

const SOURCES = [
  { value: 'added', label: 'Added' },
  { value: 'played', label: 'Played' },
]
const SOURCE_ARIA = {
  added: 'Showing recently added, tap to show recently played',
  played: 'Showing recently played, tap to show recently added',
}

// One button showing both labels; a tap anywhere flips to the other source.
// Styled like TabBar's labels: mono caps, dim when idle, accent underline when
// active. App tokens follow the prefers-color-scheme theme (#154).
const LABEL_CLASS = 'py-0.5 border-b-2 transition-colors duration-200'
const LABEL_ACTIVE = 'text-text border-accent'
const LABEL_IDLE = 'text-text-dim border-transparent'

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
        <button
          type="button"
          aria-label={SOURCE_ARIA[source]}
          onClick={() => setSource(s => (s === 'added' ? 'played' : 'added'))}
          className="min-h-11 inline-flex items-center gap-3 px-2 bg-transparent border-none rounded-none font-mono text-xs font-bold tracking-wider uppercase cursor-pointer hover:bg-transparent"
        >
          {SOURCES.map(({ value, label }) => (
            <span
              key={value}
              data-active={source === value}
              className={`${LABEL_CLASS} ${source === value ? LABEL_ACTIVE : LABEL_IDLE}`}
            >
              {label}
            </span>
          ))}
        </button>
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
