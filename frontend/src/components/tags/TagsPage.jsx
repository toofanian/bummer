import { memo, useMemo, useState } from 'react'
import PageBar from '../PageBar'
import TagTree from '../library/TagTree'
import { Menu, NameInput } from '../library/TagMenus'
import BottomSheet from '../library/BottomSheet'
import LibraryAlbumList from '../library/LibraryAlbumList'
import { MoreIcon, PlusIcon, TagIcon } from '../icons'
import { albumsByTag, noFolderDrop, tagsInFolder, withNoFolder } from '../../lib/tagTree'
import { organizeAlbums } from '../../lib/organize'
import { plural } from '../../lib/libraryGroups'

const NO_ALBUMS = []

// The header, in the Library's style (#354): the section name as an
// uppercase tab label with the amber underline, then + New and Edit as plain
// controls. Phone: the label across the width, the controls in a row under
// it, like the Library's tabs and control row. Desktop: one row. It sits above
// the scroll pane, never in it (#291).
const control = 'flex items-center gap-1.5 h-9 px-1 bg-transparent border-none rounded-none text-[13px] font-semibold hover:bg-transparent'

function TreeHeader({ isMobile, canEdit, editing, onToggleEdit, addItems }) {
  const [addMenu, setAddMenu] = useState(false)
  // Phone: the choices slide up in a sheet. A pick slides it down (open turns
  // false) and the sheet calls onClose once it is out of sight.
  const [sheetOpen, setSheetOpen] = useState(false)
  const title = (
    <h1 className={`relative m-0 flex items-center justify-center font-display font-normal uppercase tracking-[0.03em] leading-none text-text ${isMobile ? 'h-11 text-[15px]' : 'h-full text-[18px]'}`}>
      Tags
      <span aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" />
    </h1>
  )
  const controls = (
    <>
      {/* Hidden, not removed, while editing, so the row doesn't shift. */}
      <span className="relative" style={editing ? { visibility: 'hidden' } : undefined}>
        <button
          type="button"
          aria-label="Add tag or folder"
          aria-haspopup="menu"
          title="New tag or folder"
          className={`${control} text-text`}
          onClick={() => { if (isMobile) setSheetOpen(true); setAddMenu(v => !v) }}
        >
          <span className="flex text-text-dim"><PlusIcon size={14} /></span>
          New
        </button>
        {addMenu && !isMobile && <Menu label="Add" align="right" items={addItems} onClose={() => setAddMenu(false)} />}
        {addMenu && isMobile && (
          <BottomSheet title="New" open={sheetOpen} onClose={() => { setSheetOpen(false); setAddMenu(false) }}>
            <div role="menu" aria-label="Add" className="py-2">
              {addItems.map(item => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="w-full block text-left px-6 py-3 text-[15px] text-text bg-transparent border-none rounded-none active:bg-hover hover:bg-transparent"
                  onClick={() => { setSheetOpen(false); item.onSelect() }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </BottomSheet>
        )}
      </span>
      {canEdit && (
        <button
          type="button"
          aria-label={editing ? 'Done editing tags' : 'Edit tags'}
          className={`${control} ${editing ? 'text-accent' : 'text-text'}`}
          onClick={onToggleEdit}
        >
          {editing ? 'Done' : 'Edit'}
        </button>
      )}
    </>
  )
  if (isMobile) {
    return (
      <div className="flex-shrink-0">
        <div className="border-b border-border">{title}</div>
        <div className="flex items-center justify-between gap-2 h-11 px-3 border-b border-border">{controls}</div>
      </div>
    )
  }
  return (
    <div className="flex-shrink-0 mx-6 flex items-stretch gap-4 h-12 border-b border-border">
      {title}
      <div className="flex-1" />
      <div className="flex items-center gap-3">{controls}</div>
    </div>
  )
}

// One tag's albums (#354): its name and count, then the Library's album grid.
function TagAlbums({ tag, albums, isMobile, listProps }) {
  const groups = useMemo(() => organizeAlbums(albums, 'artist'), [albums])
  return (
    <div data-testid="tag-albums" className="flex-1 min-h-0 flex flex-col">
      <div className="flex-shrink-0 flex items-baseline gap-3 px-3 md:px-6 pt-4 pb-3">
        <h2 className={`m-0 min-w-0 truncate font-display font-extrabold normal-case tracking-normal leading-tight text-text ${isMobile ? 'text-[26px]' : 'text-[22px]'}`}>{tag.name}</h2>
        <span className="flex-shrink-0 text-[13px] text-text-dim">{plural(albums.length, 'album')}</span>
      </div>
      <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain ${isMobile ? 'px-2 pb-4' : 'px-6 pb-24'}`}>
        {albums.length
          ? (
            <LibraryAlbumList
              groups={groups}
              mode="artist"
              viewMode="grid"
              isMobile={isMobile}
              resetKey={`tag:${tag.id}`}
              scrollKey={`tag-${tag.id}`}
              {...listProps}
            />
          )
          : <p className="py-6 text-sm text-text-dim">No albums with this tag yet.</p>}
      </div>
    </div>
  )
}

/**
 * The Tags section (#354): the user's tags and folders as a big tree, to keep
 * them and their organization in view. Folders open in place to show their
 * tags; a picked tag opens as its own page with Back.
 *
 * selectedId: the open tag, or null for the tree. onSelect(id) opens one;
 * onBack leaves it. Organizing (+, Edit, the tag menu) works as in the
 * Library filter.
 */
function TagsPage({
  tree: realTree,
  albums,
  albumCollectionMap = {},
  selectedId = null,
  onSelect,
  onBack,
  backLabel = 'Tags',
  isMobile = false,
  onCreateTag,
  onCreateFolder,
  onManageFolders,
  onRenameTag,
  onDeleteTag,
  onTreeDrop,
  tagsError = false,
  onRetryTags,
  playingId = null,
  playbackPaused = false,
  onOpenAlbum,
  onArtistClick,
  onEditTags,
  rotationMap = null,
  footer = null,
}) {
  const [editing, setEditing] = useState(false)
  const [naming, setNaming] = useState(null) // 'tag' | 'folder' | null
  const [tagMenu, setTagMenu] = useState(null) // tag id
  // Tags in no folder show in a "No folder" folder of their own.
  const tree = useMemo(() => withNoFolder(realTree), [realTree])
  const onDrop = useMemo(() => onTreeDrop && ((drag, target) => {
    const real = noFolderDrop(drag, target)
    if (real) onTreeDrop(...real)
  }), [onTreeDrop])
  const byTag = useMemo(() => albumsByTag(albums, albumCollectionMap), [albums, albumCollectionMap])

  const tagsById = useMemo(() => {
    const out = new Map()
    const walk = nodes => nodes.forEach(n => (n.kind === 'tag' ? out.set(n.id, n) : walk(n.children)))
    walk(tree.folders)
    walk(tree.tags)
    return out
  }, [tree])

  const hasTags = tree.folders.length > 0 || tree.tags.length > 0
  const canEdit = !!onTreeDrop && hasTags
  const isEditing = editing && canEdit
  const shown = tagsById.get(selectedId) ?? null
  const listProps = { albumCollectionMap, playingId, playbackPaused, onOpenAlbum, onArtistClick, onEditTags, rotationMap }

  const rowDetail = node => {
    if (node.kind === 'folder') return { count: tagsInFolder(node) }
    const list = byTag.get(node.id) ?? NO_ALBUMS
    return {
      lead: <span data-testid="tag-symbol" className="flex-shrink-0 flex text-accent"><TagIcon size={18} /></span>,
      sub: plural(list.length, 'album'),
    }
  }

  const tagExtra = node => {
    if (node.kind !== 'tag' || !onDeleteTag) return null
    const open = tagMenu === node.id
    return (
      <span className="relative flex-shrink-0">
        <button
          type="button"
          aria-label={`More for ${node.name}`}
          aria-haspopup="menu"
          className="flex items-center justify-center w-9 h-9 p-0 bg-transparent border-none rounded-none text-text-dim hover:text-text hover:bg-transparent"
          onClick={e => { e.stopPropagation(); setTagMenu(open ? null : node.id) }}
        >
          <MoreIcon size={18} />
        </button>
        {open && (
          <Menu
            label={`${node.name} actions`}
            onClose={() => setTagMenu(null)}
            items={[{ label: 'Delete tag', confirm: `Delete “${node.name}”?`, danger: true, onSelect: () => onDeleteTag(node.id) }]}
          />
        )}
      </span>
    )
  }

  const addItems = [
    onCreateTag && { label: 'New tag', onSelect: () => setNaming('tag') },
    onCreateFolder && { label: 'New folder', onSelect: () => setNaming('folder') },
    onManageFolders && { label: 'Manage folders', onSelect: onManageFolders },
  ].filter(Boolean)

  return (
    <>
      {shown && (
        <div className="flex-1 min-h-0 flex flex-col">
          <PageBar title="Tag" backLabel={backLabel} onBack={onBack} />
          <TagAlbums tag={shown} albums={byTag.get(shown.id) ?? NO_ALBUMS} isMobile={isMobile} listProps={listProps} />
        </div>
      )}
      {/* Kept while a tag is open, only hidden, so Back finds the same
          folders open and the same scroll. */}
      <div hidden={!!shown} className="flex-1 min-h-0 flex flex-col">
        <TreeHeader
          isMobile={isMobile}
          canEdit={canEdit}
          editing={isEditing}
          addItems={addItems}
          onToggleEdit={() => {
            if (!isEditing) { setNaming(null); setTagMenu(null) }
            setEditing(!isEditing)
          }}
        />
        <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain ${isMobile ? 'pb-4' : 'px-3 pb-24'}`}>
          <div data-testid="tag-tree-column" className={isMobile ? '' : 'max-w-[720px]'}>
          {naming && (
            <div className="px-3">
              <NameInput
                placeholder={naming === 'tag' ? 'New tag name' : 'New folder name'}
                onSubmit={name => (naming === 'tag' ? onCreateTag(name, null) : onCreateFolder(name, null))}
                onDone={() => setNaming(null)}
              />
            </div>
          )}
          {tagsError && !hasTags ? (
            <div className="flex items-center gap-2 px-4 py-3 text-[14px] text-text-dim">
              <span>Couldn’t load your tags.</span>
              {onRetryTags && (
                <button type="button" className="p-0 bg-transparent border-none text-accent underline hover:bg-transparent" onClick={onRetryTags}>Retry</button>
              )}
            </div>
          ) : hasTags ? (
            <TagTree
              tree={tree}
              selected={null}
              onSelect={filter => { if (filter?.kind === 'tag') onSelect?.(filter.id) }}
              variant="page"
              rowDetail={rowDetail}
              renderExtra={tagExtra}
              editing={isEditing}
              onDrop={onDrop}
              onRename={onRenameTag}
            />
          ) : !naming && (
            <p className="px-4 py-3 text-[14px] text-text-dim">No tags yet.</p>
          )}
          </div>
        </div>
        {/* Albums to tag (#354), under the tree, not while sorting it. On
            desktop it sits above the fixed playback bar (80px). */}
        {!shown && !isEditing && footer && <div className={`flex-shrink-0 ${isMobile ? '' : 'mb-20'}`}>{footer}</div>}
      </div>
    </>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't show.
export default memo(TagsPage)
