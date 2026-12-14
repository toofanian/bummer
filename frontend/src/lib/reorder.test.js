import { computeReorder } from './reorder'

describe('computeReorder', () => {
  it('moves the active id to the over id position', () => {
    expect(computeReorder(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a'])
    expect(computeReorder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
  })

  it('returns the same list when ids match', () => {
    const ids = ['a', 'b']
    expect(computeReorder(ids, 'a', 'a')).toBe(ids)
  })

  it('returns the same list when an id is missing', () => {
    const ids = ['a', 'b']
    expect(computeReorder(ids, 'a', 'z')).toBe(ids)
    expect(computeReorder(ids, 'z', 'a')).toBe(ids)
  })
})
