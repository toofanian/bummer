import { describe, it, expect } from 'vitest'
import { ROTATION_LEVELS, rotationLabel, rotationCounts, isRotationLevel, rotationMapFromMetadata } from './rotation'
import { filterLibraryAlbums, filterExistsIn, filterLabel } from './libraryFilter'

const albums = [{ service_id: 'a' }, { service_id: 'b' }, { service_id: 'c' }, { service_id: 'd' }]
const map = { a: 'core', b: 'core', c: 'low' }

describe('rotation (#312)', () => {
  it('has the three levels in order, no Situational (#362)', () => {
    expect(ROTATION_LEVELS.map(l => l.label)).toEqual(['Core', 'High', 'Low'])
    expect(ROTATION_LEVELS.map(l => l.value)).toEqual(['core', 'high', 'low'])
  })

  it('labels levels and Unassigned', () => {
    expect(rotationLabel('high')).toBe('High')
    expect(rotationLabel('none')).toBe('Unassigned')
    expect(rotationLabel(null)).toBe(null)
  })

  it('checks levels', () => {
    expect(isRotationLevel('low')).toBe(true)
    expect(isRotationLevel('none')).toBe(false)
    expect(isRotationLevel('heavy')).toBe(false)
    expect(isRotationLevel('situational')).toBe(false)
  })

  it('counts albums per level, plus Unassigned', () => {
    expect(rotationCounts(albums, map)).toEqual({ core: 2, high: 0, low: 1, none: 1 })
  })

  it('ignores metadata for albums no longer in the library', () => {
    expect(rotationCounts(albums, { ...map, gone: 'high' }).high).toBe(0)
  })

  it('builds the map from /metadata/all, skipping albums with no rotation', () => {
    expect(rotationMapFromMetadata({ a: { tier: 'S', rotation: 'core' }, b: { tier: 'A', rotation: null }, c: { rotation: 'bogus' }, d: { rotation: 'situational' } }))
      .toEqual({ a: 'core' })
  })
})

describe('rotation filter', () => {
  const ctx = { rotationMap: map }

  it('keeps albums at that level', () => {
    expect(filterLibraryAlbums(albums, { kind: 'rotation', id: 'core' }, ctx).map(a => a.service_id)).toEqual(['a', 'b'])
  })

  it('Unassigned keeps albums with no level', () => {
    expect(filterLibraryAlbums(albums, { kind: 'rotation', id: 'none' }, ctx).map(a => a.service_id)).toEqual(['d'])
  })

  it('exists for every level and Unassigned, not for anything else', () => {
    expect(filterExistsIn({ kind: 'rotation', id: 'low' }, ctx)).toBe(true)
    expect(filterExistsIn({ kind: 'rotation', id: 'none' }, ctx)).toBe(true)
    expect(filterExistsIn({ kind: 'rotation', id: 'heavy' }, ctx)).toBe(false)
    // A saved Situational filter from before #362 no longer exists.
    expect(filterExistsIn({ kind: 'rotation', id: 'situational' }, ctx)).toBe(false)
  })

  it('is named after the level', () => {
    expect(filterLabel({ kind: 'rotation', id: 'low' }, ctx)).toBe('Low')
    expect(filterLabel({ kind: 'rotation', id: 'none' }, ctx)).toBe('Unassigned')
  })
})
