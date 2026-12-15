import { describe, it, expect } from 'vitest'
import { formatReleaseDate, formatAlbumType, totalDurationMs, formatTotalLength } from './albumDetails'

describe('formatReleaseDate', () => {
  it('formats year precision', () => {
    expect(formatReleaseDate('1997', 'year')).toBe('1997')
  })
  it('formats month precision', () => {
    expect(formatReleaseDate('1997-06', 'month')).toBe('Jun 1997')
  })
  it('formats day precision', () => {
    expect(formatReleaseDate('1997-06-16', 'day')).toBe('Jun 16, 1997')
  })
  it('infers precision from the string when missing', () => {
    expect(formatReleaseDate('1997', null)).toBe('1997')
    expect(formatReleaseDate('1997-06', undefined)).toBe('Jun 1997')
    expect(formatReleaseDate('1997-06-16')).toBe('Jun 16, 1997')
  })
  it('returns null for a missing date', () => {
    expect(formatReleaseDate(null, 'day')).toBeNull()
    expect(formatReleaseDate('', 'day')).toBeNull()
  })
})

describe('formatAlbumType', () => {
  it('maps Spotify album types', () => {
    expect(formatAlbumType('album')).toBe('Album')
    expect(formatAlbumType('single')).toBe('Single / EP')
    expect(formatAlbumType('compilation')).toBe('Compilation')
  })
  it('returns null when missing', () => {
    expect(formatAlbumType(null)).toBeNull()
  })
})

describe('totalDurationMs', () => {
  it('sums duration_ms across tracks', () => {
    expect(totalDurationMs([{ duration_ms: 1000 }, { duration_ms: 2500 }])).toBe(3500)
  })
  it('ignores tracks without duration_ms', () => {
    expect(totalDurationMs([{ duration_ms: 1000 }, {}])).toBe(1000)
  })
  it('returns 0 for no tracks', () => {
    expect(totalDurationMs([])).toBe(0)
    expect(totalDurationMs(null)).toBe(0)
  })
})

describe('formatTotalLength', () => {
  it('formats minutes under an hour', () => {
    expect(formatTotalLength(42 * 60000 + 20000)).toBe('42 min')
  })
  it('formats hours and minutes', () => {
    expect(formatTotalLength(65 * 60000)).toBe('1 hr 5 min')
  })
  it('rounds sub-minute totals up to 1 min', () => {
    expect(formatTotalLength(30000)).toBe('1 min')
  })
  it('returns null for zero', () => {
    expect(formatTotalLength(0)).toBeNull()
  })
})
