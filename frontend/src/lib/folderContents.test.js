import { getFolderContents, getFolderPath } from './folderContents'

const TAGS = [
  { id: 'rock', name: 'Rock', parent_tag_id: null, position: 1 },
  { id: 'jazz', name: 'Jazz', parent_tag_id: null, position: 0 },
  { id: '90s', name: '90s', parent_tag_id: 'rock', position: 0 },
  { id: 'grunge', name: 'Grunge', parent_tag_id: '90s', position: 0 },
]

const COLLECTIONS = [
  { id: 'c1', name: 'Untagged A' },
  { id: 'c2', name: 'Rock classics' },
  { id: 'c3', name: 'Seattle' },
  { id: 'c4', name: 'Multi' },
  { id: 'c5', name: 'Orphan tag' },
]

const MAP = {
  c2: ['rock'],
  c3: ['grunge'],
  c4: ['rock', 'jazz'],
  c5: ['deleted-tag'],
}

const ALBUMS = {
  c2: [{ service_id: 'a2', image_url: 'http://img/2.jpg' }],
  c3: [{ service_id: 'a3', image_url: 'http://img/3.jpg' }],
  c4: [{ service_id: 'a4', image_url: null }, { service_id: 'a5', image_url: 'http://img/5.jpg' }],
}

const args = (folderId) => ({
  allFolders: TAGS, collections: COLLECTIONS, collectionFoldersMap: MAP, albumsByCollection: ALBUMS, folderId,
})

describe('getFolderContents', () => {
  it('root shows root folders (by position) and collections with no existing folder', () => {
    const { folders, collections } = getFolderContents(args(null))
    expect(folders.map(f => f.id)).toEqual(['jazz', 'rock'])
    // c5 only references a tag that no longer exists -> treated as untagged
    expect(collections.map(c => c.id)).toEqual(['c1', 'c5'])
  })

  it('inside a folder shows direct child folders and directly tagged collections only', () => {
    const { folders, collections } = getFolderContents(args('rock'))
    expect(folders.map(f => f.id)).toEqual(['90s'])
    // c3 is in grunge (a descendant) -> not listed directly in rock
    expect(collections.map(c => c.id)).toEqual(['c2', 'c4'])
  })

  it('a collection with several folders appears in each', () => {
    expect(getFolderContents(args('jazz')).collections.map(c => c.id)).toEqual(['c4'])
    expect(getFolderContents(args('rock')).collections.map(c => c.id)).toContain('c4')
  })

  it('folder item count = direct child folders + direct collections', () => {
    const rock = getFolderContents(args(null)).folders.find(f => f.id === 'rock')
    expect(rock.itemCount).toBe(3) // 90s + c2 + c4
    const grunge = getFolderContents(args('90s')).folders[0]
    expect(grunge.itemCount).toBe(1)
  })

  it('folder covers come from collections in its subtree, direct first, max 4', () => {
    const rock = getFolderContents(args(null)).folders.find(f => f.id === 'rock')
    // c2 then c4 (direct), then c3 (descendant); one cover per collection
    expect(rock.covers).toEqual(['http://img/2.jpg', 'http://img/5.jpg', 'http://img/3.jpg'])
    const jazz = getFolderContents(args(null)).folders.find(f => f.id === 'jazz')
    expect(jazz.covers).toEqual(['http://img/5.jpg'])
  })

  it('unknown folder id yields empty contents', () => {
    expect(getFolderContents(args('nope'))).toEqual({ folders: [], collections: [] })
  })
})

describe('getFolderPath', () => {
  it('returns [] at root', () => {
    expect(getFolderPath(TAGS, null)).toEqual([])
  })
  it('returns ancestors from root to the folder', () => {
    expect(getFolderPath(TAGS, 'grunge').map(t => t.name)).toEqual(['Rock', '90s', 'Grunge'])
  })
  it('returns [] for an unknown folder', () => {
    expect(getFolderPath(TAGS, 'nope')).toEqual([])
  })
})
