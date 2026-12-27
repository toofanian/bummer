import { describe, it, expect } from 'vitest'
import { albumSubject, artistNames } from './sheetSubject'

describe('sheet subject', () => {
  it('names artists given as strings or as { name } (Home data)', () => {
    expect(artistNames({ artists: ['A', 'B'] })).toBe('A, B')
    expect(artistNames({ artists: [{ name: 'A' }, { name: 'B' }] })).toBe('A, B')
    expect(artistNames({})).toBe('')
  })

  it('uses the artists as the subtitle by default', () => {
    expect(albumSubject({ name: 'X', image_url: null, artists: [{ name: 'A' }] }).subtitle).toBe('A')
  })
})
