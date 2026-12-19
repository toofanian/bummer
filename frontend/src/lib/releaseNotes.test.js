import { describe, it, expect, vi } from 'vitest'
import { fetchReleaseNotes, formatReleaseDate } from './releaseNotes'

const RELEASES = [
  { version: 'v1.3.0', date: '2026-12-20T18:00:00Z', new: ['Tags tab'], improved: ['Faster'], fixed: ['Stutter'] },
]

describe('fetchReleaseNotes', () => {
  it('reads GET /release-notes from the API base', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases: RELEASES }) })
    await expect(fetchReleaseNotes({ apiBase: '/api/', fetchFn })).resolves.toEqual({ releases: RELEASES, roadmap: [] })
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

describe('formatReleaseDate', () => {
  it('formats as month day, year in UTC', () => {
    expect(formatReleaseDate('2026-12-20T03:00:00Z')).toBe('Dec 20, 2026')
  })
  it('is empty for missing or bad dates', () => {
    expect(formatReleaseDate(null)).toBe('')
    expect(formatReleaseDate('nope')).toBe('')
  })
})
