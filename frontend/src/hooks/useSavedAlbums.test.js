import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useSavedAlbums, mergeSaved, SAVED_ALBUMS_KEY } from './useSavedAlbums'

const ALBUM = { service_id: 'mb:1', name: 'Blue Train', artists: [{ id: 'mb:a', name: 'John Coltrane' }] }

function res(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => { localStorage.clear() })

describe('mergeSaved', () => {
  it('adds saved albums the synced library lacks, with artist names flattened', () => {
    const synced = [{ service_id: 's1', name: 'S', artists: ['X'] }]
    const merged = mergeSaved(synced, [ALBUM, { service_id: 's1', name: 'dup', artists: [] }])
    expect(merged.map(a => a.service_id)).toEqual(['s1', 'mb:1'])
    expect(merged[1].artists).toEqual(['John Coltrane'])
  })
  it('returns the synced list itself when nothing is saved', () => {
    const synced = []
    expect(mergeSaved(synced, [])).toBe(synced)
  })
})

describe('useSavedAlbums', () => {
  it('starts from what this device remembers', () => {
    localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify([ALBUM]))
    const { result } = renderHook(() => useSavedAlbums({ apiFetch: vi.fn() }))
    expect(result.current.savedAlbums).toEqual([ALBUM])
    expect(result.current.isSaved('mb:1')).toBe(true)
  })

  it('takes the list from /startup and remembers it', () => {
    const { result } = renderHook(() => useSavedAlbums({ apiFetch: vi.fn() }))
    act(() => result.current.setSavedAlbums([ALBUM]))
    expect(JSON.parse(localStorage.getItem(SAVED_ALBUMS_KEY))).toEqual([ALBUM])
  })

  it('saves at once, then keeps the server copy', async () => {
    const apiFetch = vi.fn(async () => res({ album: { ...ALBUM, added_at: '2026-12-27T00:00:00Z', source: 'musicbrainz' } }))
    const { result } = renderHook(() => useSavedAlbums({ apiFetch }))
    let p
    act(() => { p = result.current.saveAlbum(ALBUM) })
    expect(result.current.isSaved('mb:1')).toBe(true)
    await act(async () => { await p })
    expect(apiFetch).toHaveBeenCalledWith('/library/albums', expect.objectContaining({ method: 'POST', body: JSON.stringify({ album: ALBUM }) }))
    expect(result.current.savedAlbums[0].added_at).toBe('2026-12-27T00:00:00Z')
  })

  it('puts it back and says so when saving fails', async () => {
    const notify = vi.fn()
    const apiFetch = vi.fn(async () => res({ detail: 'nope' }, 500))
    const { result } = renderHook(() => useSavedAlbums({ apiFetch, notify }))
    await act(async () => { await result.current.saveAlbum(ALBUM) })
    expect(result.current.isSaved('mb:1')).toBe(false)
    expect(notify).toHaveBeenCalledWith("Couldn't add Blue Train to your library.", expect.anything())
  })

  it('removes at once, and restores it if the server refuses', async () => {
    const notify = vi.fn()
    let ok = true
    const apiFetch = vi.fn(async () => (ok ? res({ removed: true }) : res({}, 500)))
    const { result } = renderHook(() => useSavedAlbums({ apiFetch, notify }))
    act(() => result.current.setSavedAlbums([ALBUM]))
    await act(async () => { await result.current.removeSavedAlbum('mb:1') })
    expect(apiFetch).toHaveBeenCalledWith('/library/albums/mb%3A1', expect.objectContaining({ method: 'DELETE' }))
    expect(result.current.savedAlbums).toEqual([])
    act(() => result.current.setSavedAlbums([ALBUM]))
    ok = false
    await act(async () => { await result.current.removeSavedAlbum('mb:1') })
    await waitFor(() => expect(result.current.savedAlbums).toEqual([ALBUM]))
    expect(notify).toHaveBeenCalledWith("Couldn't remove Blue Train from your library.", expect.anything())
  })
})
