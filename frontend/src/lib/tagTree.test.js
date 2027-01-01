import { describe, it, expect } from 'vitest'
import { buildTagTree, tagIdsForFilter, filterAlbumsByTag, filterName, albumsByTag, tagsInFolder, withNoFolder, noFolderDrop, NO_FOLDER, hasTagNamed, tagMatches, tagsIn } from './tagTree'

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

  it('tagsInFolder counts distinct tags anywhere inside a folder', () => {
    const moods = tree.folders[0]
    expect(tagsInFolder(moods)).toBe(2)
    expect(tagsInFolder(tree.folders[1])).toBe(1)
  })
})

describe('withNoFolder (#354)', () => {
  it('puts the tags in no folder into a "No folder" folder after the real ones', () => {
    const tree = withNoFolder(buildTagTree(folders, collections, map))
    expect(tree.tags).toEqual([])
    const last = tree.folders.at(-1)
    expect(last).toMatchObject({ kind: 'folder', id: NO_FOLDER, name: 'No folder', fixed: true })
    expect(last.children.map(n => n.name)).toEqual(['Everything I love', 'Stale'])
  })

  it('leaves a tree with no loose tags alone', () => {
    const t = buildTagTree(folders, [collections[1]], { 't-coffee': ['f-calm'] })
    expect(withNoFolder(t)).toBe(t)
  })

  it('noFolderDrop reads "No folder" as the top level', () => {
    expect(noFolderDrop({ kind: 'tag', id: 't', parentId: NO_FOLDER }, { position: 'into', id: NO_FOLDER }))
      .toEqual([{ kind: 'tag', id: 't', parentId: null }, { position: 'into', id: null }])
    expect(noFolderDrop({ kind: 'tag', id: 't', parentId: 'f' }, { position: 'before', kind: 'tag', id: 'u', parentId: NO_FOLDER }))
      .toEqual([{ kind: 'tag', id: 't', parentId: 'f' }, { position: 'before', kind: 'tag', id: 'u', parentId: null }])
    expect(noFolderDrop({ kind: 'folder', id: 'f', parentId: null }, { position: 'after', kind: 'folder', id: NO_FOLDER, parentId: null }))
      .toEqual([{ kind: 'folder', id: 'f', parentId: null }, { position: 'into', id: null }])
    expect(noFolderDrop({ kind: 'folder', id: NO_FOLDER, parentId: null }, { position: 'into', id: 'f' })).toBeNull()
  })
})

describe('tag search (#462)', () => {
  const tree = {
    folders: [
      { kind: 'folder', id: 'f1', name: 'Moods', children: [
        { kind: 'folder', id: 'f2', name: 'Calm', children: [{ kind: 'tag', id: 't1', name: 'Sunday drive' }] },
        { kind: 'tag', id: 't2', name: 'Rainy' },
      ] },
    ],
    tags: [{ kind: 'tag', id: 't3', name: 'Driving' }, { kind: 'tag', id: 't4', name: 'Gym' }],
  }

  it('lists matches flat with their folder path, names starting with the query first, each tag once', () => {
    const t = { ...tree, folders: [...tree.folders, { kind: 'folder', id: 'f3', name: 'Road', children: [{ kind: 'tag', id: 't3', name: 'Driving' }] }] }
    expect(tagMatches(t, 'driv')).toEqual([
      { id: 't3', name: 'Driving', path: [] },
      { id: 't1', name: 'Sunday drive', path: ['Moods', 'Calm'] },
    ])
    expect(tagMatches(t, '')).toEqual([])
  })

  it('finds a tag by its exact name', () => {
    expect(hasTagNamed(tree, ' driving ')).toBe(true)
    expect(hasTagNamed(tree, 'driv')).toBe(false)
  })
})

describe('an album\'s tags (#554)', () => {
  const tree = {
    folders: [
      { kind: 'folder', id: 'f1', name: 'Moods', children: [
        { kind: 'folder', id: 'f2', name: 'Calm', children: [{ kind: 'tag', id: 't1', name: 'Sunday drive' }] },
        { kind: 'tag', id: 't2', name: 'Rainy' },
      ] },
      { kind: 'folder', id: 'f3', name: 'Road', children: [{ kind: 'tag', id: 't1', name: 'Sunday drive' }] },
    ],
    tags: [{ kind: 'tag', id: 't3', name: 'Driving' }, { kind: 'tag', id: 't4', name: 'Gym' }],
  }

  it('lists the given tags in the Tags page order (folders first, loose tags last), each once, with its folder path', () => {
    expect(tagsIn(tree, new Set(['t4', 't1', 't3']))).toEqual([
      { id: 't1', name: 'Sunday drive', path: ['Moods', 'Calm'] },
      { id: 't3', name: 'Driving', path: [] },
      { id: 't4', name: 'Gym', path: [] },
    ])
    expect(tagsIn(tree, new Set())).toEqual([])
  })
})
