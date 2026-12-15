import { describe, it, expect } from 'vitest'
import { planTreeDrop, applyFolderPlan, applyTagOrder, dropPosition } from './tagTreeDrop'

const folders = [
  { id: 'f-moods', name: 'Moods', parent_tag_id: null, position: 0 },
  { id: 'f-calm', name: 'Calm', parent_tag_id: 'f-moods', position: 0 },
  { id: 'f-loud', name: 'Loud', parent_tag_id: 'f-moods', position: 1 },
  { id: 'f-archive', name: 'Archive', parent_tag_id: null, position: 1 },
  { id: 'f-old', name: 'Old', parent_tag_id: 'f-archive', position: 0 },
]
const collections = [
  { id: 't-love', name: 'Everything I love' },
  { id: 't-car', name: 'Car' },
  { id: 't-dinner', name: 'Dinner party' },
  { id: 't-coffee', name: 'Sunday coffee' },
]
const map = {
  't-dinner': ['f-moods', 'f-archive'],
  't-coffee': ['f-moods'],
}
const ctx = { folders, collections, collectionFoldersMap: map }

describe('planTreeDrop: folders', () => {
  it('reorders a folder among its siblings', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'folder', id: 'f-archive', parentId: null },
      { position: 'before', kind: 'folder', id: 'f-moods', parentId: null })
    expect(plan).toEqual({ kind: 'folder', id: 'f-archive', parentId: null, moved: false, siblingIds: ['f-archive', 'f-moods'] })
  })

  it('places a folder after the target when dropped after it', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'folder', id: 'f-calm', parentId: 'f-moods' },
      { position: 'after', kind: 'folder', id: 'f-loud', parentId: 'f-moods' })
    expect(plan.siblingIds).toEqual(['f-loud', 'f-calm'])
    expect(plan.moved).toBe(false)
  })

  it('returns null when the order does not change', () => {
    expect(planTreeDrop(ctx,
      { kind: 'folder', id: 'f-calm', parentId: 'f-moods' },
      { position: 'before', kind: 'folder', id: 'f-loud', parentId: 'f-moods' })).toBeNull()
  })

  it('moves a folder into another folder, at the end of its subfolders', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'folder', id: 'f-calm', parentId: 'f-moods' },
      { position: 'into', id: 'f-archive' })
    expect(plan).toEqual({ kind: 'folder', id: 'f-calm', parentId: 'f-archive', moved: true, siblingIds: ['f-old', 'f-calm'] })
  })

  it('moves a folder to another level when dropped between rows there', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'folder', id: 'f-old', parentId: 'f-archive' },
      { position: 'after', kind: 'folder', id: 'f-moods', parentId: null })
    expect(plan).toEqual({ kind: 'folder', id: 'f-old', parentId: null, moved: true, siblingIds: ['f-moods', 'f-old', 'f-archive'] })
  })

  it('puts a folder dropped next to a tag after the folders of that level', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'folder', id: 'f-old', parentId: 'f-archive' },
      { position: 'before', kind: 'tag', id: 't-love', parentId: null })
    expect(plan.siblingIds).toEqual(['f-moods', 'f-archive', 'f-old'])
  })

  it('refuses to drop a folder into itself or one of its subfolders', () => {
    expect(planTreeDrop(ctx, { kind: 'folder', id: 'f-moods', parentId: null }, { position: 'into', id: 'f-moods' })).toBeNull()
    expect(planTreeDrop(ctx, { kind: 'folder', id: 'f-moods', parentId: null }, { position: 'into', id: 'f-calm' })).toBeNull()
    expect(planTreeDrop(ctx, { kind: 'folder', id: 'f-moods', parentId: null },
      { position: 'before', kind: 'folder', id: 'f-loud', parentId: 'f-moods' })).toBeNull()
  })

  it('returns null for a folder dropped into the folder it is already in', () => {
    // Already the last subfolder of Moods.
    expect(planTreeDrop(ctx, { kind: 'folder', id: 'f-loud', parentId: 'f-moods' }, { position: 'into', id: 'f-moods' })).toBeNull()
  })
})

describe('planTreeDrop: tags', () => {
  it('reorders a tag among tags', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-car', parentId: null },
      { position: 'before', kind: 'tag', id: 't-love', parentId: null })
    expect(plan).toEqual({ kind: 'tag', id: 't-car', order: ['t-car', 't-love', 't-dinner', 't-coffee'] })
  })

  it('moves a loose tag into a folder', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-car', parentId: null },
      { position: 'into', id: 'f-calm' })
    expect(plan).toEqual({ kind: 'tag', id: 't-car', folderIds: ['f-calm'] })
  })

  it('moves a tag from one folder to another and keeps its other folders', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-dinner', parentId: 'f-archive' },
      { position: 'into', id: 'f-calm' })
    expect(plan).toEqual({ kind: 'tag', id: 't-dinner', folderIds: ['f-moods', 'f-calm'] })
  })

  it('takes a tag out of a folder when dropped among the top-level tags, in that spot', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-coffee', parentId: 'f-moods' },
      { position: 'after', kind: 'tag', id: 't-love', parentId: null })
    expect(plan).toEqual({ kind: 'tag', id: 't-coffee', folderIds: [], order: ['t-love', 't-coffee', 't-car', 't-dinner'] })
  })

  it('moves a tag dropped next to a folder row into that row’s level', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-car', parentId: null },
      { position: 'after', kind: 'folder', id: 'f-loud', parentId: 'f-moods' })
    expect(plan).toEqual({ kind: 'tag', id: 't-car', folderIds: ['f-moods'] })
  })

  it('returns null when a tag is dropped into a folder it is already in', () => {
    expect(planTreeDrop(ctx, { kind: 'tag', id: 't-coffee', parentId: 'f-moods' }, { position: 'into', id: 'f-moods' })).toBeNull()
  })

  it('returns null when a tag is dropped onto itself', () => {
    expect(planTreeDrop(ctx, { kind: 'tag', id: 't-car', parentId: null },
      { position: 'before', kind: 'tag', id: 't-car', parentId: null })).toBeNull()
  })

  it('merges a folder it is already in rather than listing it twice', () => {
    const plan = planTreeDrop(ctx,
      { kind: 'tag', id: 't-dinner', parentId: 'f-archive' },
      { position: 'into', id: 'f-moods' })
    expect(plan).toEqual({ kind: 'tag', id: 't-dinner', folderIds: ['f-moods'] })
  })
})

describe('applyFolderPlan', () => {
  it('sets the new parent and positions of the siblings', () => {
    const next = applyFolderPlan(folders, { kind: 'folder', id: 'f-calm', parentId: 'f-archive', moved: true, siblingIds: ['f-old', 'f-calm'] })
    const byId = Object.fromEntries(next.map(f => [f.id, f]))
    expect(byId['f-calm']).toMatchObject({ parent_tag_id: 'f-archive', position: 1 })
    expect(byId['f-old']).toMatchObject({ position: 0 })
    expect(byId['f-loud']).toMatchObject({ parent_tag_id: 'f-moods', position: 1 })
  })
})

describe('applyTagOrder', () => {
  it('sorts the tags into the new order with fresh positions', () => {
    const next = applyTagOrder(collections, ['t-car', 't-love', 't-dinner', 't-coffee'])
    expect(next.map(c => c.id)).toEqual(['t-car', 't-love', 't-dinner', 't-coffee'])
    expect(next[0].position).toBe(0)
  })
})

describe('dropPosition', () => {
  const rect = { top: 100, height: 40 }
  it('splits a tag row into before and after halves', () => {
    expect(dropPosition({ kind: 'tag', ...rect, y: 110 })).toBe('before')
    expect(dropPosition({ kind: 'tag', ...rect, y: 130 })).toBe('after')
  })
  it('gives a folder row an into zone in the middle', () => {
    expect(dropPosition({ kind: 'folder', ...rect, y: 105 })).toBe('before')
    expect(dropPosition({ kind: 'folder', ...rect, y: 120 })).toBe('into')
    expect(dropPosition({ kind: 'folder', ...rect, y: 136 })).toBe('after')
  })
  it('drops into an open folder from its lower edge too, since its rows show right under it', () => {
    expect(dropPosition({ kind: 'folder', ...rect, y: 136, open: true })).toBe('into')
  })
})
