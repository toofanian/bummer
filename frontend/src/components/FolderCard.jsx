import { Folder } from 'lucide-react'
import CoverMosaic, { EMPTY_CELL_BG } from './CoverMosaic'
import { CARD_CAPTION_CLASS, CARD_TOP_OFFSET_CLASS } from './cardLayout'
import { itemCountLabel } from '../lib/folderContents'

// Grid tile for a folder (a tag). Looks like a CollectionCard with a stacked
// back edge and a folder badge so it reads as a container.
export default function FolderCard({ folder, onOpen }) {
  const covers = (folder.covers || []).slice(0, 4)
  return (
    <div className={`relative ${CARD_TOP_OFFSET_CLASS}`} data-testid="folder-card">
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
        <div className="aspect-square w-full relative">
          {covers.length === 0 ? (
            <div data-testid="folder-card-empty" className={`w-full h-full ${EMPTY_CELL_BG} flex items-center justify-center text-text-dim`}>
              <Folder className="size-1/3" strokeWidth={1.25} aria-hidden="true" />
            </div>
          ) : (
            <CoverMosaic covers={covers.map((src, i) => ({ key: i, src, alt: '' }))} />
          )}
          <span
            data-testid="folder-badge"
            className="absolute left-1.5 bottom-1.5 flex items-center justify-center rounded bg-surface/85 text-text p-1 shadow-sm"
          >
            <Folder className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div data-testid="card-caption" className={CARD_CAPTION_CLASS}>
          <div className="text-sm font-medium leading-snug text-text line-clamp-2 break-words" title={folder.name}>
            {folder.name}
          </div>
          <div className="text-xs text-text-dim">{itemCountLabel(folder.itemCount)}</div>
        </div>
      </button>
    </div>
  )
}
