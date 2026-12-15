// Drag and drop in the Library filter's Edit mode (#275). Pure functions only.
//
// A drag is { kind: 'tag'|'folder', id, parentId } where parentId is the folder
// the dragged row was shown in (null at the top level; a tag can show in more
// than one folder). A target is { position: 'into', id: folderId } or
// { position: 'before'|'after', kind, id, parentId } for a row it lands next to.
//
// planTreeDrop returns what to save, or null when nothing would change or the
// drop isn't allowed:
//   { kind: 'folder', id, parentId, moved, siblingIds }  new parent and the
//     order of the folders at that level
//   { kind: 'tag', id, folderIds?, order? }  the tag's folders, and the order
//     of every tag, when either changes

const byPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.name ?? '').localeCompare(b.name ?? '')

function isInside(folders, folderId, ancestorId) {
  const parentOf = new Map(folders.map(f => [f.id, f.parent_tag_id ?? null]))
  const seen = new Set()
  let cur = folderId
  while (cur && !seen.has(cur)) {
    if (cur === ancestorId) return true
    seen.add(cur)
    cur = parentOf.get(cur) ?? null
  }
  return false
}

function insertAt(ids, id, target, after) {
  const rest = ids.filter(x => x !== id)
  let i = target == null ? rest.length : rest.indexOf(target)
  if (i < 0) i = rest.length
  else if (target != null && after) i += 1
  return [...rest.slice(0, i), id, ...rest.slice(i)]
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

function planFolder({ folders }, drag, target) {
  const parentId = target.position === 'into' ? target.id : (target.parentId ?? null)
  if (parentId && isInside(folders, parentId, drag.id)) return null
  const current = folders.filter(f => (f.parent_tag_id ?? null) === parentId).sort(byPosition).map(f => f.id)
  const nextTo = target.position !== 'into' && target.kind === 'folder' ? target.id : null
  if (nextTo === drag.id) return null
  const siblingIds = insertAt(current, drag.id, nextTo, target.position === 'after')
  const moved = parentId !== (drag.parentId ?? null)
  if (!moved && same(siblingIds, current)) return null
  return { kind: 'folder', id: drag.id, parentId, moved, siblingIds }
}

function planTag({ collections, collectionFoldersMap = {} }, drag, target) {
  if (target.position !== 'into' && target.kind === 'tag' && target.id === drag.id) return null
  const parentId = target.position === 'into' ? target.id : (target.parentId ?? null)
  const from = drag.parentId ?? null
  const plan = { kind: 'tag', id: drag.id }

  if (parentId !== from) {
    const current = collectionFoldersMap[drag.id] ?? []
    const next = current.filter(id => id !== from)
    if (parentId && !next.includes(parentId)) next.push(parentId)
    if (!same(next, current)) plan.folderIds = next
  }

  if (target.position !== 'into' && target.kind === 'tag') {
    const ids = collections.map(c => c.id)
    const order = insertAt(ids, drag.id, target.id, target.position === 'after')
    if (!same(order, ids)) plan.order = order
  }

  return plan.folderIds || plan.order ? plan : null
}

export function planTreeDrop(ctx, drag, target) {
  if (!drag || !target) return null
  return drag.kind === 'folder' ? planFolder(ctx, drag, target) : planTag(ctx, drag, target)
}

// The folder list after a folder plan, for showing it before the server answers.
export function applyFolderPlan(folders, plan) {
  const pos = new Map(plan.siblingIds.map((id, i) => [id, i]))
  return folders.map(f => {
    if (f.id === plan.id) return { ...f, parent_tag_id: plan.parentId, position: pos.get(f.id) }
    return pos.has(f.id) ? { ...f, position: pos.get(f.id) } : f
  })
}

// The tag list in a new order.
export function applyTagOrder(collections, order) {
  const pos = new Map(order.map((id, i) => [id, i]))
  return collections
    .map(c => (pos.has(c.id) ? { ...c, position: pos.get(c.id) } : c))
    .sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity))
}

// Where a row dragged with its middle at y lands on a row: before or after a
// tag; before, into or after a folder (into covers its middle half, and its
// lower edge too when it is open, since its contents show right under it).
export function dropPosition({ kind, top, height, y, open = false }) {
  const t = height ? (y - top) / height : 0.5
  if (kind !== 'folder') return t < 0.5 ? 'before' : 'after'
  if (t < 0.25) return 'before'
  if (t > 0.75 && !open) return 'after'
  return 'into'
}
