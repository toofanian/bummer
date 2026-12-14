import { useState, useEffect } from 'react'
import AlbumPromptRow from './AlbumPromptRow'
import CollectionPicker from './CollectionPicker'
import { apiFetch } from '../api'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

// Same inverted-pill tokens as ViewToggle: app tokens (not shadcn muted) so the
// active segment keeps strong contrast under prefers-color-scheme dark (#154).
const SOURCE_ITEM_CLASS =
  'h-6 min-w-0 px-2 text-xs bg-transparent border-none text-text-dim hover:bg-surface-2 hover:text-text ' +
  'aria-pressed:bg-text aria-pressed:text-bg aria-pressed:font-semibold aria-pressed:hover:bg-text aria-pressed:hover:text-bg'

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
        <ToggleGroup
          value={[source]}
          onValueChange={(v) => { if (v?.[0]) setSource(v[0]) }}
          aria-label="Recent albums"
          className="border border-border rounded-lg overflow-hidden"
        >
          <ToggleGroupItem value="added" className={SOURCE_ITEM_CLASS}>Added</ToggleGroupItem>
          <ToggleGroupItem value="played" className={SOURCE_ITEM_CLASS}>Played</ToggleGroupItem>
        </ToggleGroup>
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
