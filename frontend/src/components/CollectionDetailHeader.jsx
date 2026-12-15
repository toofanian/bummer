import { useState } from 'react'
import { Folder } from 'lucide-react'
import FolderPicker from './FolderPicker'
import { getFolderPath } from '../lib/folderContents'

export default function CollectionDetailHeader({
  name,
  description,
  albumCount,
  onBack,
  onDescriptionChange,
  onRename,
  allFolders,
  selectedFolderIds,
  onFoldersChange,
  onCreateFolder,
  // Desktop only (#281): the page's own search box, now that the top bar is gone.
  search = '',
  onSearchChange,
}) {
  const [editName, setEditName] = useState(name || '')
  const [desc, setDesc] = useState(description || '')
  const [pickerOpen, setPickerOpen] = useState(false)
  const showFolderPicker =
    Array.isArray(allFolders) && typeof onFoldersChange === 'function'

  function handleNameBlur() {
    const trimmed = editName.trim()
    if (trimmed && trimmed !== name) {
      onRename(trimmed)
    } else {
      setEditName(name || '')
    }
  }

  function handleDescBlur() {
    const trimmed = desc.trim()
    if (trimmed !== (description || '')) {
      onDescriptionChange(trimmed || null)
    }
  }

  return (
    <div className="px-4 py-2 border-b border-border bg-surface flex-shrink-0">
      <div className="flex items-center gap-3">
        <button className="tap-target flex-shrink-0 text-sm text-text-dim bg-transparent border-none transition-colors duration-150 hover:text-text hover:bg-transparent" onClick={onBack}>← Back</button>
        <div className="flex-1 min-w-0">
          <input
            className="!font-display !text-[24px] uppercase tracking-[0.02em] leading-tight !bg-transparent !border-none w-full !p-0 outline-none"
            placeholder="Tag name"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            onBlur={handleNameBlur}
            onKeyDown={e => e.key === 'Enter' && e.target.blur()}
          />
          <input
            className="bg-transparent border-none text-xs text-text-dim w-full p-0 outline-none"
            placeholder="Add a description…"
            value={desc}
            onChange={e => setDesc(e.target.value)}
            onBlur={handleDescBlur}
            onKeyDown={e => e.key === 'Enter' && e.target.blur()}
          />
        </div>
        <span className="text-sm text-text-dim flex-shrink-0">{albumCount} albums</span>
        {onSearchChange && (
          <input
            aria-label="Search…"
            placeholder="Search…"
            value={search}
            onChange={e => onSearchChange(e.target.value)}
            className="w-48 flex-shrink-0 bg-bg text-text border border-border rounded px-2.5 py-1 text-sm"
          />
        )}
      </div>
      {showFolderPicker && (() => {
        const paths = (selectedFolderIds ?? [])
          .map(id => getFolderPath(allFolders, id))
          .filter(path => path.length > 0)
          .map(path => path.map(t => t.name).join(' › '))
        return (
          <div className="mt-1.5 flex items-center gap-2 min-w-0" data-testid="collection-folder-picker">
            <Folder className="size-3.5 text-text-dim flex-shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0 truncate text-xs text-text-dim">
              {paths.length > 0 ? <>In: <span className="text-text">{paths.join(', ')}</span></> : 'Not in a folder'}
            </span>
            <button
              type="button"
              aria-label="Add to folder"
              className="tap-target flex-shrink-0 bg-transparent border border-border rounded-[3px] px-3 py-1 text-xs text-text cursor-pointer hover:bg-surface-2 min-h-[32px]"
              onClick={() => setPickerOpen(true)}
            >
              Folders
            </button>
          </div>
        )
      })()}
      {pickerOpen && (
        <FolderPicker
          allFolders={allFolders}
          selectedIds={selectedFolderIds ?? []}
          onChange={onFoldersChange}
          onCreateFolder={onCreateFolder}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}
