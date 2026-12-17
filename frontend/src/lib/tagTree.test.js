import { describe, it, expect } from 'vitest'
import { buildTagTree, tagIdsForFilter, filterAlbumsByTag, filterName, albumsByTag, firstTagId, tagsInFolder } from './tagTree'

const folders = [
  { id: 'f-moods', name: 'Moods', parent_tag_id: null, position: 0 },
  { id: 'f-calm', name: 'Calm', parent_tag_id: 'f-moods', position: 0 },
  { id: 'f-archive', name: 'Archive', parent_tag_id: null, position: 1 },
]
const collections = [
  { id: 't-love', name: 'Everything I love' },
  { id: 't-coffee', name: 'Sunday coffee' },
  { id: 't-dinner', name: 'Dinner party' },
  { id: 't-stale', name: 'Stale' },
]
const map = {
  't-coffee': ['f-calm'],
  't-dinner': ['f-moods', 'f-archive'],
  't-stale': ['f-gone'],
}

describe('buildTagTree', () => {
  it('nests folders by parent and position, with their tags after subfolders', () => {
    const { folders: roots } = buildTagTree(folders, collections, map)
    expect(roots.map(n => n.name)).toEqual(['Moods', 'Archive'])
    const moods = roots[0]
    expect(moods.children.map(n => `${n.kind}:${n.name}`)).toEqual(['folder:Calm', 'tag:Dinner party'])
    expect(moods.children[0].children.map(n => n.name)).toEqual(['Sunday coffee'])
    // A tag in two folders shows in both.
    expect(roots[1].children.map(n => n.name)).toEqual(['Dinner party'])
  })

  it('lists tags in no (existing) folder as loose tags', () => {
    const { tags } = buildTagTree(folders, collections, map)
    expect(tags.map(t => t.name)).toEqual(['Everything I love', 'Stale'])
  })
})

describe('tagIdsForFilter', () => {
  it('a tag filter is just that tag', () => {
    expect([...tagIdsForFilter({ kind: 'tag', id: 't-love' }, folders, map)]).toEqual(['t-love'])
  })
  it('a folder filter takes every tag inside it, nested folders included', () => {
    expect([...tagIdsForFilter({ kind: 'folder', id: 'f-moods' }, folders, map)].sort()).toEqual(['t-coffee', 't-dinner'])
  })
})

describe('filterAlbumsByTag', () => {
  const albums = [{ service_id: 'a' }, { service_id: 'b' }, { service_id: 'c' }]
  const membership = { a: ['t-coffee'], b: ['t-love'] }
  it('returns every album with no filter', () => {
    expect(filterAlbumsByTag(albums, null, folders, map, membership)).toBe(albums)
  })
  it('keeps albums in any tag the filter covers', () => {
    expect(filterAlbumsByTag(albums, { kind: 'folder', id: 'f-moods' }, folders, map, membership).map(a => a.service_id)).toEqual(['a'])
    expect(filterAlbumsByTag(albums, { kind: 'tag', id: 't-love' }, folders, map, membership).map(a => a.service_id)).toEqual(['b'])
  })
})

describe('filterName', () => {
  it('names the selected folder or tag, or All albums', () => {
    expect(filterName(null, folders, collections)).toBe('All albums')
    expect(filterName({ kind: 'folder', id: 'f-calm' }, folders, collections)).toBe('Calm')
    expect(filterName({ kind: 'tag', id: 't-love' }, folders, collections)).toBe('Everything I love')
    expect(filterName({ kind: 'tag', id: 'gone' }, folders, collections)).toBe('All albums')
  })
})

describe('Tags section helpers (#354)', () => {
  const tree = buildTagTree(folders, collections, map)

  it('albumsByTag lists each tag\'s albums in library order', () => {
    const albums = [{ service_id: 'a' }, { service_id: 'b' }, { service_id: 'c' }]
    const byTag = albumsByTag(albums, { a: ['t-love'], b: ['t-love', 't-dinner'], gone: ['t-love'] })
    expect(byTag.get('t-love').map(a => a.service_id)).toEqual(['a', 'b'])
    expect(byTag.get('t-dinner').map(a => a.service_id)).toEqual(['b'])
    expect(byTag.get('t-coffee')).toBeUndefined()
  })

  it('firstTagId is the first tag in the order the tree shows (folders first)', () => {
    expect(firstTagId(tree)).toBe('t-coffee')
    expect(firstTagId(buildTagTree([], collections, {}))).toBe('t-love')
    expect(firstTagId(buildTagTree([], [], {}))).toBeNull()
  })

  it('tagsInFolder counts distinct tags anywhere inside a folder', () => {
    const moods = tree.folders[0]
    expect(tagsInFolder(moods)).toBe(2)
    expect(tagsInFolder(tree.folders[1])).toBe(1)
  })
})
