import { useMemo } from 'react'
import CollectionGrid from './CollectionGrid'

const MAX_COVERS = 4

// Grid of built-in bins (Genres or Decades, #260). Same cards as your own
// collections; a bin opens into a read-only album list.
export default function BuiltInBins({ bins, loading = false, onOpen, emptyMessage }) {
  const covers = useMemo(() => Object.fromEntries(bins.map(b => {
    const withArt = b.albums.filter(a => a.image_url)
    return [b.id, (withArt.length ? withArt : b.albums).slice(0, MAX_COVERS)]
  })), [bins])

  if (loading && bins.length === 0) {
    return (
      <div data-testid="inline-loading-spinner" className="flex items-center justify-center py-16">
        <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain" data-testid="built-in-bins">
      <CollectionGrid
        collections={bins}
        albumsByCollection={covers}
        onOpen={onOpen}
        emptyMessage={emptyMessage}
      />
    </div>
  )
}
