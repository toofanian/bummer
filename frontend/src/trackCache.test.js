import { describe, it, expect, vi } from 'vitest'
import { cachedTracks, resetTrackCache } from './trackCache'

const TRACKS = [{ service_id: 't1', name: 'One' }]

describe('cachedTracks', () => {
  it('fetches an album once and reuses the result', async () => {
    const fetcher = vi.fn(async () => TRACKS)
    expect(await cachedTracks('a1', fetcher)).toBe(TRACKS)
    expect(await cachedTracks('a1', fetcher)).toBe(TRACKS)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('shares an in-flight request', async () => {
    const fetcher = vi.fn(async () => TRACKS)
    await Promise.all([cachedTracks('a1', fetcher), cachedTracks('a1', fetcher)])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('does not cache failures', async () => {
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(TRACKS)
    await expect(cachedTracks('a1', fetcher)).rejects.toThrow('boom')
    expect(await cachedTracks('a1', fetcher)).toBeUndefined()
    expect(await cachedTracks('a1', fetcher)).toBe(TRACKS)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('can be reset', async () => {
    const fetcher = vi.fn(async () => TRACKS)
    await cachedTracks('a1', fetcher)
    resetTrackCache()
    await cachedTracks('a1', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe('peekTracks (#344)', () => {
  it('gives a loaded track list at once, and null before it has loaded', async () => {
    const { cachedTracks, peekTracks, resetTrackCache } = await import('./trackCache')
    resetTrackCache()
    expect(peekTracks('a1')).toBeNull()
    const p = cachedTracks('a1', async () => [{ name: 'One' }])
    expect(peekTracks('a1')).toBeNull()
    await p
    expect(peekTracks('a1')).toEqual([{ name: 'One' }])
  })
})
