// Pure helpers for the unified folder/collection browser.
// A collection is "in" a folder when its collectionFoldersMap entry contains
// that folder id (direct membership only).
import { buildFolderTree, findNode } from './folderTree'

const MAX_COVERS = 4

function firstCover(albums) {
  const withArt = (albums || []).find(a => a.image_url)
  return withArt ? withArt.image_url : null
}

/**
 * Items shown at one level of the browser.
 * Root (folderId null): root folders + collections with no existing folder.
 * Folder: direct child folders + collections filed in that folder.
 * Folders come back with `itemCount` and `covers` (subtree mosaic).
 */
export function getFolderContents({ allFolders, collections, collectionFoldersMap, albumsByCollection, folderId }) {
  const tree = buildFolderTree(allFolders || [])
  const folderIds = new Set((allFolders || []).map(t => t.id))
  const map = collectionFoldersMap || {}
  const albums = albumsByCollection || {}
  const foldersOf = (c) => (map[c.id] || []).filter(id => folderIds.has(id))
  const directIn = (id) => (collections || []).filter(c => foldersOf(c).includes(id))

  let childNodes
  let levelCollections
  if (folderId == null) {
    childNodes = tree
    levelCollections = (collections || []).filter(c => foldersOf(c).length === 0)
  } else {
    const node = findNode(tree, folderId)
    if (!node) return { folders: [], collections: [] }
    childNodes = node.children
    levelCollections = directIn(folderId)
  }

  function subtreeCollections(node) {
    // Breadth-first: direct collections first, then descendants'.
    const seen = new Set()
    const out = []
    const queue = [node]
    while (queue.length) {
      const n = queue.shift()
      for (const c of directIn(n.id)) {
        if (!seen.has(c.id)) { seen.add(c.id); out.push(c) }
      }
      queue.push(...n.children)
    }
    return out
  }

  const folders = childNodes.map(node => {
    const covers = []
    for (const c of subtreeCollections(node)) {
      const cover = firstCover(albums[c.id])
      if (cover) covers.push(cover)
      if (covers.length === MAX_COVERS) break
    }
    return {
      id: node.id,
      name: node.name,
      parent_tag_id: node.parent_tag_id ?? null,
      itemCount: node.children.length + directIn(node.id).length,
      covers,
    }
  })

  return { folders, collections: levelCollections }
}

/** Ancestor chain (root first) ending at folderId; [] at root/unknown. */
export function getFolderPath(allFolders, folderId) {
  if (folderId == null) return []
  const byId = new Map((allFolders || []).map(t => [t.id, t]))
  const path = []
  let cur = byId.get(folderId)
  const guard = new Set()
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id)
    path.unshift(cur)
    cur = cur.parent_tag_id ? byId.get(cur.parent_tag_id) : null
  }
  return path
}

export function itemCountLabel(n) {
  return `${n} ${n === 1 ? 'item' : 'items'}`
}
