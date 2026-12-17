import { memo, useMemo, useState } from 'react'
import CoverMosaic from '../CoverMosaic'
import PageBar from '../PageBar'
import TagTree from '../library/TagTree'
import { Menu, NameInput } from '../library/TagMenus'
import LibraryAlbumList from '../library/LibraryAlbumList'
import { MoreIcon, PlusIcon } from '../icons'
import { albumsByTag, firstTagId, tagsInFolder } from '../../lib/tagTree'
import { organizeAlbums } from '../../lib/organize'
import { plural } from '../../lib/libraryGroups'

const NO_ALBUMS = []

const coversOf = list => list.filter(a => a.image_url).slice(0, 4).map(a => ({ key: a.service_id, src: a.image_url }))

// The bar at the top of the tree: the section's name, + and Edit/Done. It sits
// above the scroll pane, never in it (#291).
function TreeHeader({ canEdit, editing, onToggleEdit, addItems }) {
  const [addMenu, setAddMenu] = useState(false)
  return (
    <div className="flex-shrink-0 flex items-center gap-1 h-12 pl-3 md:pl-4 pr-2 bg-bar border-b border-border">
      <h1 className="flex-1 min-w-0 m-0 font-display font-extrabold text-[22px] leading-none normal-case tracking-normal text-text">Tags</h1>
      {/* Hidden, not removed, while editing, so Done takes Edit's place. */}
      <span className="relative" style={editing ? { visibility: 'hidden' } : undefined}>
        <button
          type="button"
          aria-label="Add tag or folder"
          aria-haspopup="menu"
          title="New tag or folder"
          className="flex items-center justify-center w-10 h-10 p-0 bg-transparent border-none text-text-dim hover:text-text hover:bg-transparent"
          onClick={() => setAddMenu(v => !v)}
        >
          <PlusIcon size={18} />
        </button>
        {addMenu && <Menu label="Add" items={addItems} onClose={() => setAddMenu(false)} />}
      </span>
      {canEdit && (
        <button
          type="button"
          aria-label={editing ? 'Done editing tags' : 'Edit tags'}
          className={`flex-shrink-0 flex items-center justify-center w-14 h-10 p-0 bg-transparent border-none text-[15px] font-semibold hover:bg-transparent ${editing ? 'text-accent' : 'text-text-dim hover:text-text'}`}
          onClick={onToggleEdit}
        >
          {editing ? 'Done' : 'Edit'}
        </button>
      )}
    </div>
  )
}

// One tag's albums (#354): its name and count, then the Library's album grid.
function TagAlbums({ tag, albums, isMobile, listProps }) {
  const groups = useMemo(() => organizeAlbums(albums, 'artist'), [albums])
  return (
    <div data-testid="tag-albums" className="flex-1 min-h-0 flex flex-col">
      <div className={`flex-shrink-0 flex items-baseline gap-3 px-3 md:px-6 ${isMobile ? 'pt-4 pb-3' : 'h-12 items-center bg-bar border-b border-border'}`}>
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
 * them and their organization in view. Desktop shows the picked tag's albums
 * beside the tree (the first tag until one is picked); on the phone a picked
 * tag opens as its own page with Back.
 *
 * selectedId: the picked tag, or null. onSelect(id) picks one; onBack leaves a
 * tag's page on the phone. Organizing (+, Edit, the tag menu) works as in the
 * Library filter.
 */
function TagsPage({
  tree,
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
}) {
  const [editing, setEditing] = useState(false)
  const [naming, setNaming] = useState(null) // 'tag' | 'folder' | null
  const [tagMenu, setTagMenu] = useState(null) // tag id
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
  // The phone shows a picked tag on its own page; desktop always shows one.
  const shownId = tagsById.has(selectedId) ? selectedId : (isMobile ? null : firstTagId(tree))
  const shown = shownId ? tagsById.get(shownId) : null
  const listProps = { albumCollectionMap, playingId, playbackPaused, onOpenAlbum, onArtistClick, onEditTags, rotationMap }

  const rowDetail = node => {
    if (node.kind === 'folder') return { count: tagsInFolder(node) }
    const list = byTag.get(node.id) ?? NO_ALBUMS
    return {
      lead: (
        <span className="w-10 h-10 flex-shrink-0 overflow-hidden rounded-sm">
          <CoverMosaic covers={coversOf(list)} sizes={20} />
        </span>
      ),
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

  if (isMobile && shown) {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <PageBar title="Tag" backLabel={backLabel} onBack={onBack} />
        <TagAlbums tag={shown} albums={byTag.get(shown.id) ?? NO_ALBUMS} isMobile listProps={listProps} />
      </div>
    )
  }

  const treePane = (
    <div className={`min-h-0 flex flex-col ${isMobile ? 'flex-1' : 'w-[320px] flex-shrink-0 border-r border-border'}`}>
      <TreeHeader
        canEdit={canEdit}
        editing={isEditing}
        addItems={addItems}
        onToggleEdit={() => {
          if (!isEditing) { setNaming(null); setTagMenu(null) }
          setEditing(!isEditing)
        }}
      />
      <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain ${isMobile ? 'pb-4' : 'pb-24'}`}>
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
            selected={shown ? { kind: 'tag', id: shown.id } : null}
            onSelect={filter => { if (filter?.kind === 'tag') onSelect?.(filter.id) }}
            variant="page"
            rowDetail={rowDetail}
            renderExtra={tagExtra}
            editing={isEditing}
            onDrop={onTreeDrop}
            onRename={onRenameTag}
          />
        ) : !naming && (
          <p className="px-4 py-3 text-[14px] text-text-dim">No tags yet.</p>
        )}
      </div>
    </div>
  )

  if (isMobile) return <div className="flex-1 min-h-0 flex flex-col">{treePane}</div>

  return (
    <div className="flex-1 min-h-0 flex">
      {treePane}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {shown
          ? <TagAlbums tag={shown} albums={byTag.get(shown.id) ?? NO_ALBUMS} listProps={listProps} />
          : <p className="px-6 py-6 text-sm text-text-dim">Your tags’ albums show here.</p>}
      </div>
    </div>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't show.
export default memo(TagsPage)
