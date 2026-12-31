import { describe, it, expect } from 'vitest'
import { buildTimeline, localDay } from './historyTimeline'

const play = (id, at) => ({ album: { service_id: id }, played_at: at })

describe('buildTimeline (#424)', () => {
  it('puts a gap between the plays either side of it, newest first', () => {
    const days = [{ date: 'x', plays: [play('a', '2026-04-18T20:00:00Z'), play('b', '2026-04-18T10:00:00Z')] }]
    const gaps = [{ start: '2026-04-18T12:00:00Z', end: '2026-04-18T18:00:00Z' }]
    const items = buildTimeline(days, gaps)
    expect(items.map(i => i.gap ? 'gap' : i.album.service_id)).toEqual(['a', 'gap', 'b'])
  })

  it('groups by the day in the user\'s time zone, not the server\'s', () => {
    const at = '2026-04-18T03:30:00Z'
    const items = buildTimeline([{ date: '2026-04-18', plays: [play('a', at)] }], [])
    expect(items[0]._date).toBe(localDay(at))
    const d = new Date(at)
    expect(localDay(at)).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  })

  it('shows a day heading on the first item of each day, gap or play', () => {
    const days = [{ date: 'x', plays: [play('a', '2026-04-18T20:00:00Z'), play('b', '2026-04-16T10:00:00Z')] }]
    const gaps = [{ start: '2026-04-16T12:00:00Z', end: '2026-04-17T12:00:00Z' }]
    const items = buildTimeline(days, gaps)
    expect(items.map(i => i._showDate)).toEqual([true, true, true])
  })

  it('keeps gaps with no plays', () => {
    const items = buildTimeline([], [{ start: '2026-04-16T12:00:00Z', end: '2026-04-17T12:00:00Z' }])
    expect(items).toHaveLength(1)
    expect(items[0].gap).toBe(true)
  })
})
