import { Folder, ChevronRight } from 'lucide-react'
import { itemCountLabel } from '../lib/folderContents'

// List-view row for a folder; matches CollectionList row height (40px).
export default function FolderRow({ folder, onOpen }) {
  return (
    <button
      type="button"
      data-testid="folder-list-row"
      aria-label={`Open folder ${folder.name}`}
      onClick={() => onOpen(folder.id)}
      style={{ height: 40 }}
      className="w-full flex items-center gap-2 px-2 bg-transparent border-0 border-b border-border rounded-none text-left cursor-pointer hover:bg-bg-elevated transition-colors duration-150"
    >
      <Folder className="size-4 text-text-dim flex-shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0 text-sm text-text truncate">{folder.name}</span>
      <span className="text-xs text-text-dim flex-shrink-0">{itemCountLabel(folder.itemCount)}</span>
      <ChevronRight className="size-4 text-text-dim flex-shrink-0" aria-hidden="true" />
    </button>
  )
}
