import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useCatalogSearch } from './useCatalogSearch'
import { CatalogBusyError, SupersededError } from '../lib/musicbrainz'

const ALBUM = { service_id: 'mb:1', name: 'Blue Train', artists: [{ id: 'mb:a', name: 'John Coltrane' }] }

describe('useCatalogSearch', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  async function flush(ms) {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  }

  it('waits for a pause in typing, then searches once', async () => {
    const client = { searchAlbums: vi.fn(async () => [ALBUM]) }
    const { result, rerender } = renderHook(({ q }) => useCatalogSearch(q, { client }), { initialProps: { q: 'bl' } })
    rerender({ q: 'blu' })
    rerender({ q: 'blue' })
    await flush(499)
    expect(client.searchAlbums).not.toHaveBeenCalled()
    await flush(1)
    expect(client.searchAlbums).toHaveBeenCalledTimes(1)
    expect(client.searchAlbums).toHaveBeenCalledWith('blue')
    expect(result.current).toEqual({ status: 'done', albums: [ALBUM] })
  })

  it('stays idle for blank or one-letter text', async () => {
    const client = { searchAlbums: vi.fn(async () => [ALBUM]) }
    const { result } = renderHook(() => useCatalogSearch(' b ', { client }))
    await flush(600)
    expect(client.searchAlbums).not.toHaveBeenCalled()
    expect(result.current).toEqual({ status: 'idle', albums: [] })
  })

  it('shows loading while waiting', async () => {
    let resolve
    const client = { searchAlbums: vi.fn(() => new Promise(r => { resolve = r })) }
    const { result } = renderHook(() => useCatalogSearch('blue', { client }))
    await flush(500)
    expect(result.current.status).toBe('loading')
    await act(async () => { resolve([ALBUM]) })
    expect(result.current.status).toBe('done')
  })

  it('reports busy when MusicBrainz keeps refusing', async () => {
    const client = { searchAlbums: vi.fn(async () => { throw new CatalogBusyError() }) }
    const { result } = renderHook(() => useCatalogSearch('blue', { client }))
    await flush(500)
    expect(result.current).toEqual({ status: 'busy', albums: [] })
  })

  it('reports error on other failures', async () => {
    const client = { searchAlbums: vi.fn(async () => { throw new TypeError('Failed to fetch') }) }
    const { result } = renderHook(() => useCatalogSearch('blue', { client }))
    await flush(500)
    expect(result.current.status).toBe('error')
  })

  it('ignores a replaced search and answers from the newest text only', async () => {
    const resolvers = {}
    const client = { searchAlbums: vi.fn(q => new Promise((res, rej) => { resolvers[q] = { res, rej } })) }
    const { result, rerender } = renderHook(({ q }) => useCatalogSearch(q, { client }), { initialProps: { q: 'blue' } })
    await flush(500)
    rerender({ q: 'blue train' })
    await flush(500)
    await act(async () => { resolvers.blue.rej(new SupersededError()) })
    expect(result.current.status).toBe('loading')
    await act(async () => { resolvers['blue train'].res([ALBUM]) })
    expect(result.current).toEqual({ status: 'done', albums: [ALBUM] })
  })

  it('drops a late answer for text that has changed', async () => {
    const resolvers = {}
    const client = { searchAlbums: vi.fn(q => new Promise(res => { resolvers[q] = res })) }
    const { result, rerender } = renderHook(({ q }) => useCatalogSearch(q, { client }), { initialProps: { q: 'blue' } })
    await flush(500)
    rerender({ q: 'red' })
    await act(async () => { resolvers.blue([ALBUM]) })
    expect(result.current.albums).toEqual([])
  })
})
