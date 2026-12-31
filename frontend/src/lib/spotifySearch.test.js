import { describe, it, expect, vi } from 'vitest'
import { createSpotifySearch } from './spotifySearch'

const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

describe('createSpotifySearch: Library search beyond the library, from Spotify (#397)', () => {
  it('is named Spotify, searches albums and artists, and has no label search', async () => {
    const apiFetch = vi.fn(async path => res(path.includes('type=artist') ? { artists: [{ id: 'x', name: 'A' }] } : { albums: [{ service_id: 'b' }] }))
    const s = createSpotifySearch({ apiFetch })
    expect(s.name).toBe('Spotify')
    expect(s.labels).toBeNull()
    expect(await s.albums('blue note')).toEqual([{ service_id: 'b' }])
    expect(apiFetch).toHaveBeenCalledWith('/library/spotify-search?q=blue%20note&type=album')
    expect(await s.artists('a')).toEqual([{ id: 'x', name: 'A' }])
    await s.albums(' Blue Note ')
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })

  it('rejects on a failed answer, and tries again next time', async () => {
    const apiFetch = vi.fn().mockResolvedValueOnce(res({}, 500)).mockResolvedValueOnce(res({ albums: [] }))
    const s = createSpotifySearch({ apiFetch })
    await expect(s.albums('x')).rejects.toThrow()
    expect(await s.albums('x')).toEqual([])
  })
})
