import { describe, it, expect } from 'vitest'
import { dayLabel } from './dayLabel'

// Digest day headers (#314): readable labels, not ISO dates.
describe('dayLabel', () => {
  const now = new Date(2026, 11, 16, 9, 0) // Wed Dec 16 2026, local time
  it('says Today and Yesterday', () => {
    expect(dayLabel('2026-12-16', now)).toBe('Today')
    expect(dayLabel('2026-12-15', now)).toBe('Yesterday')
  })
  it('gives weekday, month and day within this year', () => {
    expect(dayLabel('2026-12-14', now)).toBe('Mon, Dec 14')
    expect(dayLabel('2026-04-29', now)).toBe('Wed, Apr 29')
  })
  it('adds the year for an earlier year', () => {
    expect(dayLabel('2025-11-25', now)).toBe('Nov 25, 2025')
  })
  it('passes through anything it cannot read', () => {
    expect(dayLabel('someday', now)).toBe('someday')
  })
})
