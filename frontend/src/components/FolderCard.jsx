import { Folder } from 'lucide-react'
import { itemCountLabel } from '../lib/folderContents'

// Grid tile for a folder (a tag). Looks like a CollectionCard with a stacked
// back edge and a folder badge so it reads as a container.
export default function FolderCard({ folder, onOpen }) {
  const covers = (folder.covers || []).slice(0, 4)
  return (
    <div className="relative pt-1.5" data-testid="folder-card">
      {/* stacked-card edge */}
      <div
        aria-hidden="true"
        className="absolute top-0 left-2 right-2 h-3 rounded-t-md bg-surface-2 border border-border border-b-0"
      />
      <button
        type="button"
        aria-label={`Open folder ${folder.name}`}
        onClick={() => onOpen(folder.id)}
        className="relative w-full group flex flex-col text-left bg-bg-elevated border border-border rounded-md overflow-hidden cursor-pointer p-0 hover:bg-hover transition-colors duration-150"
      >
        <div className="aspect-square w-full bg-surface-2 relative">
          {covers.length === 0 ? (
            <div data-testid="folder-card-empty" className="w-full h-full flex items-center justify-center text-text-dim">
              <Folder className="size-1/3" strokeWidth={1.25} aria-hidden="true" />
            </div>
          ) : covers.length === 1 ? (
            <img loading="lazy" decoding="async" src={covers[0]} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
              {Array.from({ length: 4 }).map((_, i) =>
                covers[i] ? (
                  <img loading="lazy" decoding="async" key={i} src={covers[i]} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div key={i} className="bg-surface-2" aria-hidden="true" />
                ),
              )}
            </div>
          )}
          <span
            data-testid="folder-badge"
            className="absolute left-1.5 bottom-1.5 flex items-center justify-center rounded bg-surface/85 text-text p-1 shadow-sm"
          >
            <Folder className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="px-2 py-2">
          <div className="text-sm font-medium leading-snug text-text line-clamp-2 break-words" title={folder.name}>
            {folder.name}
          </div>
          <div className="text-xs text-text-dim">{itemCountLabel(folder.itemCount)}</div>
        </div>
      </button>
    </div>
  )
}
