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

  it('saves a Spotify album from search straight into the synced library (#397)', async () => {
    const sp = { service_id: 'sp1', name: 'Quarry Live', artists: [{ name: 'Basalt' }] }
    const apiFetch = vi.fn(async () => res({ album: { ...sp, added_at: '2026-12-31T00:00:00Z' }, source: 'spotify' }))
    let synced = []
    const setSynced = fn => { synced = fn(synced) }
    const { result } = renderHook(() => useSavedAlbums({ apiFetch, setSynced }))
    let kept
    await act(async () => { kept = await result.current.saveSpotifyAlbum(sp) })
    expect(apiFetch).toHaveBeenCalledWith('/library/spotify-albums/sp1', { method: 'POST' })
    expect(kept).toBe('sp1')
    expect(synced.map(a => a.service_id)).toEqual(['sp1'])
    expect(synced[0].artists).toEqual(['Basalt'])
    expect(result.current.savedAlbums).toEqual([])
  })

  it('takes a Spotify album back out and says so when saving it fails (#397)', async () => {
    const notify = vi.fn()
    let synced = []
    const setSynced = fn => { synced = fn(synced) }
    const { result } = renderHook(() => useSavedAlbums({ apiFetch: vi.fn(async () => res({}, 500)), notify, setSynced }))
    await act(async () => { await result.current.saveSpotifyAlbum({ service_id: 'sp1', name: 'Quarry Live', artists: [] }) })
    expect(synced).toEqual([])
    expect(notify).toHaveBeenCalledWith("Couldn't add Quarry Live to your library.", expect.anything())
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
    await act(async () => { await result.current.removeAlbum('mb:1') })
    expect(apiFetch).toHaveBeenCalledWith('/library/albums/mb%3A1', expect.objectContaining({ method: 'DELETE' }))
    expect(result.current.savedAlbums).toEqual([])
    act(() => result.current.setSavedAlbums([ALBUM]))
    ok = false
    await act(async () => { await result.current.removeAlbum('mb:1') })
    await waitFor(() => expect(result.current.savedAlbums).toEqual([ALBUM]))
    expect(notify).toHaveBeenCalledWith("Couldn't remove Blue Train from your library.", expect.anything())
  })

  // With Spotify connected, an album Spotify has is saved there and comes
  // back as the Spotify album: it joins the synced library, as one copy.
  it('sends the Spotify link and barcode, and moves a Spotify save into the synced library', async () => {
    const spotifyAlbum = { service_id: 'sp1', name: 'Blue Train', artists: [{ name: 'John Coltrane', id: 'a' }], added_at: '2026-12-28T00:00:00Z' }
    const apiFetch = vi.fn(async () => res({ album: spotifyAlbum, source: 'spotify' }))
    let synced = [{ service_id: 'old', name: 'Old', artists: ['X'] }]
    const setSynced = vi.fn(fn => { synced = fn(synced) })
    const { result } = renderHook(() => useSavedAlbums({ apiFetch, synced, setSynced }))
    let keptAs
    await act(async () => { keptAs = await result.current.saveAlbum(ALBUM, { spotifyId: 'sp1', barcode: '123456' }) })
    expect(keptAs).toBe('sp1')
    expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({ album: ALBUM, spotify_id: 'sp1', barcode: '123456' })
    expect(result.current.isSaved('mb:1')).toBe(false)
    expect(synced.map(a => a.service_id)).toEqual(['sp1', 'old'])
    expect(synced[0].artists).toEqual(['John Coltrane'])
  })

  it('removes a synced album at once, and puts it back in its place if the server refuses', async () => {
    const notify = vi.fn()
    let ok = true
    const apiFetch = vi.fn(async () => (ok ? res({ removed: true }) : res({}, 500)))
    const start = [{ service_id: 'a', name: 'A', artists: [] }, { service_id: 'sp1', name: 'Blue Train', artists: [] }, { service_id: 'c', name: 'C', artists: [] }]
    let synced = start
    const setSynced = vi.fn(fn => { synced = fn(synced) })
    const { result, rerender } = renderHook(() => useSavedAlbums({ apiFetch, notify, synced, setSynced }))
    await act(async () => { await result.current.removeAlbum('sp1') })
    expect(apiFetch).toHaveBeenCalledWith('/library/albums/sp1', expect.objectContaining({ method: 'DELETE' }))
    expect(synced.map(a => a.service_id)).toEqual(['a', 'c'])
    synced = start
    rerender()
    ok = false
    await act(async () => { await result.current.removeAlbum('sp1') })
    expect(synced.map(a => a.service_id)).toEqual(['a', 'sp1', 'c'])
    expect(notify).toHaveBeenCalledWith("Couldn't remove Blue Train from your library.", expect.anything())
  })

  // After connecting Spotify (#397): the saved albums Spotify has move into
  // the synced library, in batches; the rest stay saved here.
  it('adds saved albums to Spotify in batches and reports how many stayed', async () => {
    const B = { service_id: 'mb:2', name: 'B', artists: [] }
    localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify([ALBUM, B]))
    const answers = [
      { added: [{ key: 'mb:1', album: { service_id: 'sp1', name: 'Blue Train', artists: [{ name: 'John Coltrane' }] } }], kept: 0, next: 't1' },
      { added: [], kept: 1, next: null },
    ]
    const apiFetch = vi.fn(async () => res(answers.shift()))
    let synced = []
    const setSynced = vi.fn(fn => { synced = fn(synced) })
    const onMoved = vi.fn()
    const { result } = renderHook(() => useSavedAlbums({ apiFetch, synced, setSynced, onMoved }))
    let outcome
    await act(async () => { outcome = await result.current.addSavedToSpotify() })
    expect(apiFetch.mock.calls.map(c => JSON.parse(c[1].body))).toEqual([{}, { after: 't1' }])
    // Its tags and rotation follow it on screen too.
    expect(onMoved).toHaveBeenCalledWith('mb:1', 'sp1')
    expect(outcome).toEqual({ added: 1, kept: 1 })
    expect(result.current.savedAlbums.map(a => a.service_id)).toEqual(['mb:2'])
    expect(synced.map(a => a.service_id)).toEqual(['sp1'])
    expect(synced[0].artists).toEqual(['John Coltrane'])
  })

  it('stops and returns null when adding to Spotify fails', async () => {
    const apiFetch = vi.fn(async () => res({}, 500))
    const { result } = renderHook(() => useSavedAlbums({ apiFetch }))
    let outcome
    await act(async () => { outcome = await result.current.addSavedToSpotify() })
    expect(outcome).toBeNull()
  })
})
