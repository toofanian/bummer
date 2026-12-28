// The tag/folder tree that filters the Library album list (#263).
// Tags are the user's collections (UI copy only); folders hold tags and other
// folders, and a tag can sit in more than one folder. Pure functions only.

const byPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.name ?? '').localeCompare(b.name ?? '')

/**
 * { folders: [{ kind: 'folder', id, name, children }], tags: [{ kind: 'tag', id, name }] }
 * Folder children are subfolders first, then the tags in it. `tags` are the
 * tags in no existing folder.
 */
export function buildTagTree(folders = [], collections = [], collectionFoldersMap = {}) {
  const folderIds = new Set(folders.map(f => f.id))
  const tagsByFolder = new Map()
  const loose = []
  for (const c of collections) {
    const inFolders = (collectionFoldersMap[c.id] ?? []).filter(id => folderIds.has(id))
    const node = { kind: 'tag', id: c.id, name: c.name }
    if (!inFolders.length) loose.push(node)
    for (const fid of inFolders) {
      if (!tagsByFolder.has(fid)) tagsByFolder.set(fid, [])
      tagsByFolder.get(fid).push(node)
    }
  }
  const childrenOf = new Map()
  for (const f of folders) {
    const parent = f.parent_tag_id && folderIds.has(f.parent_tag_id) ? f.parent_tag_id : null
    if (!childrenOf.has(parent)) childrenOf.set(parent, [])
    childrenOf.get(parent).push(f)
  }
  const build = (parentId, seen) => (childrenOf.get(parentId) ?? [])
    .slice()
    .sort(byPosition)
    .filter(f => !seen.has(f.id))
    .map(f => {
      const next = new Set(seen).add(f.id)
      return {
        kind: 'folder',
        id: f.id,
        name: f.name,
        children: [...build(f.id, next), ...(tagsByFolder.get(f.id) ?? [])],
      }
    })
  return { folders: build(null, new Set()), tags: loose }
}

export function descendantFolderIds(folderId, folders) {
  const ids = new Set([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) {
      if (f.parent_tag_id && ids.has(f.parent_tag_id) && !ids.has(f.id)) {
        ids.add(f.id)
        grew = true
      }
    }
  }
  return ids
}

// Tag ids a filter ({ kind: 'tag'|'folder', id }) covers.
export function tagIdsForFilter(filter, folders = [], collectionFoldersMap = {}) {
  if (!filter) return new Set()
  if (filter.kind === 'tag') return new Set([filter.id])
  const inside = descendantFolderIds(filter.id, folders)
  const out = new Set()
  for (const [tagId, fids] of Object.entries(collectionFoldersMap)) {
    if ((fids ?? []).some(fid => inside.has(fid))) out.add(tagId)
  }
  return out
}

export function filterAlbumsByTag(albums, filter, folders, collectionFoldersMap, albumCollectionMap = {}) {
  if (!filter) return albums
  const tagIds = tagIdsForFilter(filter, folders, collectionFoldersMap)
  return albums.filter(a => (albumCollectionMap[a.service_id] ?? []).some(id => tagIds.has(id)))
}

export function filterName(filter, folders = [], collections = []) {
  if (!filter) return 'All albums'
  const list = filter.kind === 'folder' ? folders : collections
  return list.find(x => x.id === filter.id)?.name ?? 'All albums'
}

// Whether the folder or tag a filter points at still exists.
export function filterExists(filter, folders = [], collections = []) {
  if (!filter) return true
  const list = filter.kind === 'folder' ? folders : collections
  return list.some(x => x.id === filter.id)
}

// Tags section (#354) ---------------------------------------------------------

/** Map of tag id -> its albums, in the order of `albums`. */
export function albumsByTag(albums = [], albumCollectionMap = {}) {
  const out = new Map()
  for (const album of albums) {
    for (const id of albumCollectionMap[album.service_id] ?? []) {
      if (!out.has(id)) out.set(id, [])
      out.get(id).push(album)
    }
  }
  return out
}

/** How many different tags sit anywhere inside a folder node. */
export function tagsInFolder(folder) {
  const ids = new Set()
  const walk = node => node.children.forEach(c => (c.kind === 'tag' ? ids.add(c.id) : walk(c)))
  walk(folder)
  return ids.size
}

// The Tags section shows tags in no folder inside a folder of their own (#354).
// It is not a real folder: it can't be dragged, and dropping into it, onto it
// or among its tags means the top level.
export const NO_FOLDER = 'no-folder'

/** The tree with its loose tags moved into a "No folder" folder, last. */
export function withNoFolder(tree) {
  if (!tree.tags.length) return tree
  return {
    folders: [...tree.folders, { kind: 'folder', id: NO_FOLDER, name: 'No folder', fixed: true, children: tree.tags }],
    tags: [],
  }
}

/** A drag and target from a tree with "No folder", as the real tree sees them; null to ignore. */
export function noFolderDrop(drag, target) {
  if (drag.id === NO_FOLDER) return null
  const real = id => (id === NO_FOLDER ? null : id)
  const d = { ...drag, parentId: real(drag.parentId ?? null) }
  if (target.id === NO_FOLDER) return [d, { position: 'into', id: null }]
  return [d, { ...target, parentId: real(target.parentId ?? null) }]
}

// One field finds and makes tags (#462). -----------------------------------

/** The tree cut down to the tags whose name holds `query` and the folders they sit in. */
export function filterTagTree(tree, query) {
  const q = (query ?? '').trim().toLowerCase()
  if (!q) return tree
  const hit = n => n.name.toLowerCase().includes(q)
  const prune = nodes => nodes.flatMap(n => {
    if (n.kind === 'tag') return hit(n) ? [n] : []
    const children = prune(n.children)
    return children.length ? [{ ...n, children }] : []
  })
  return { folders: prune(tree.folders), tags: tree.tags.filter(hit) }
}

/** Every folder id in the tree, outer folders first. */
export function folderIdsOf(tree) {
  const ids = []
  const walk = nodes => nodes.forEach(n => { if (n.kind === 'folder') { ids.push(n.id); walk(n.children) } })
  walk(tree.folders)
  return ids
}

/** Whether a tag in the tree has exactly this name, case and edge spaces ignored. */
export function hasTagNamed(tree, name) {
  const q = (name ?? '').trim().toLowerCase()
  if (!q) return false
  const walk = nodes => nodes.some(n => (n.kind === 'tag' ? n.name.toLowerCase() === q : walk(n.children)))
  return walk(tree.tags) || walk(tree.folders)
}
