import { describe, it, expect, vi } from 'vitest'
import { fetchReleaseNotes, formatReleaseDate, groupByMajor } from './releaseNotes'

const RELEASES = [
  { version: 'v1.3.0', date: '2026-12-20T18:00:00Z', new: ['Tags tab'], improved: ['Faster'], fixed: ['Stutter'] },
]

describe('fetchReleaseNotes', () => {
  it('reads GET /release-notes from the API base', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases: RELEASES }) })
    await expect(fetchReleaseNotes({ apiBase: '/api/', fetchFn })).resolves.toEqual({ releases: RELEASES, roadmap: [], beta: null })
    expect(fetchFn).toHaveBeenCalledWith('/api/release-notes')
  })

  it('throws when the answer is not ok', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) })
    await expect(fetchReleaseNotes({ apiBase: '/api', fetchFn })).rejects.toThrow()
  })

  it('drops malformed entries', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ releases: [RELEASES[0], { version: 7 }, null, { version: 'v1', date: null }] }),
    })
    const { releases: out } = await fetchReleaseNotes({ apiBase: '', fetchFn })
    expect(out.map(r => r.version)).toEqual(['v1.3.0', 'v1'])
    expect(out[1]).toEqual({ version: 'v1', date: null, new: [], improved: [], fixed: [] })
  })
})

describe('roadmap', () => {
  it('reads milestones with their label, title and items', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        releases: [],
        roadmap: [
          { label: 'Next', title: 'Tags and discovery', items: ['Tags section', 7] },
          { title: '' },
          { label: null, title: 'Apple Music', items: null },
        ],
      }),
    })
    const { roadmap } = await fetchReleaseNotes({ apiBase: '', fetchFn })
    expect(roadmap).toEqual([
      { label: 'Next', title: 'Tags and discovery', items: ['Tags section'] },
      { label: null, title: 'Apple Music', items: [] },
    ])
  })
})

describe('beta (#458)', () => {
  it('reads what is on beta, grouped like a release', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ releases: [], beta: { date: '2026-12-27T19:50:00Z', new: ['Album plays', 3], fixed: null } }),
    })
    const { beta } = await fetchReleaseNotes({ apiBase: '', fetchFn })
    expect(beta).toEqual({ date: '2026-12-27T19:50:00Z', new: ['Album plays'], improved: [], fixed: [] })
  })

  it('is null when beta has nothing new or the answer has no beta', async () => {
    const empty = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases: [], beta: { new: [], improved: [], fixed: [] } }) })
    expect((await fetchReleaseNotes({ apiBase: '', fetchFn: empty })).beta).toBeNull()
    const none = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases: [] }) })
    expect((await fetchReleaseNotes({ apiBase: '', fetchFn: none })).beta).toBeNull()
  })
})

describe('formatReleaseDate', () => {
  it('formats as month day, year in UTC', () => {
    expect(formatReleaseDate('2026-12-20T03:00:00Z')).toBe('Dec 20, 2026')
  })
  it('is empty for missing or bad dates', () => {
    expect(formatReleaseDate(null)).toBe('')
    expect(formatReleaseDate('nope')).toBe('')
  })
})

describe('groupByMajor', () => {
  const r = version => ({ version, date: null, new: [], improved: [], fixed: [] })

  it('keeps the newest major version open and groups each older one', () => {
    const { current, older } = groupByMajor([r('v2.1.0'), r('v2.0.0'), r('v1.3.0'), r('v1.0.0'), r('v0.2.0')])
    expect(current.map(x => x.version)).toEqual(['v2.1.0', 'v2.0.0'])
    expect(older.map(g => [g.major, g.releases.map(x => x.version)])).toEqual([
      [1, ['v1.3.0', 'v1.0.0']],
      [0, ['v0.2.0']],
    ])
  })

  it('has no older groups while everything is one major version', () => {
    expect(groupByMajor([r('v1.2.0'), r('1.1.0'), r('v1.0.0')])).toEqual({
      current: [r('v1.2.0'), r('1.1.0'), r('v1.0.0')],
      older: [],
    })
  })

  it('keeps a version it cannot read with the release before it', () => {
    const { current, older } = groupByMajor([r('v2.0.0'), r('nightly'), r('v1.0.0')])
    expect(current.map(x => x.version)).toEqual(['v2.0.0', 'nightly'])
    expect(older[0].releases.map(x => x.version)).toEqual(['v1.0.0'])
  })

  it('handles no releases', () => {
    expect(groupByMajor([])).toEqual({ current: [], older: [] })
  })
})
