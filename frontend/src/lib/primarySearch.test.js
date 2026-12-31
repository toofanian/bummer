import { describe, it, expect, vi } from 'vitest'
import { createPrimarySearch, STORE_KEY } from './primarySearch'
import { USER_DATA_KEYS } from '../hooks/useAuth'

vi.mock('../supabaseClient', () => ({ default: {} }))
import { CatalogBusyError, SupersededError } from './musicbrainz'

const mbAlbum = { service_id: 'mb:1', name: 'Blue' }
const spAlbum = { service_id: 'sp1', name: 'Blue' }

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

const later = () => {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function make({ primary = {}, fallback, ...opts } = {}) {
  return createPrimarySearch({
    primary: { albums: vi.fn(async () => [mbAlbum]), artists: vi.fn(async () => []), labels: vi.fn(async () => []), ...primary },
    fallback: fallback === undefined ? null : fallback,
    storage: memoryStorage(),
    slowMs: 50,
    ...opts,
  })
}

describe('createPrimarySearch: MusicBrainz first, the connected service as a fallback (#551)', () => {
  it('has no service name (the section is "More music") and searches labels too', async () => {
    const s = make({ fallback: { albums: vi.fn(), artists: vi.fn(), labels: null } })
    expect(s.name).toBeNull()
    expect(typeof s.labels).toBe('function')
    expect(await s.albums('blue')).toEqual([mbAlbum])
  })

  it('never asks the fallback when MusicBrainz answers in time', async () => {
    const fallback = { albums: vi.fn(async () => [spAlbum]) }
    const s = make({ fallback })
    expect(await s.albums('blue')).toEqual([mbAlbum])
    expect(fallback.albums).not.toHaveBeenCalled()
  })

  it('uses the fallback when MusicBrainz is busy', async () => {
    const fallback = { albums: vi.fn(async () => [spAlbum]) }
    const s = make({ primary: { albums: vi.fn(async () => { throw new CatalogBusyError() }) }, fallback })
    expect(await s.albums('blue')).toEqual([spAlbum])
  })

  it('uses the fallback when MusicBrainz finds nothing', async () => {
    const fallback = { albums: vi.fn(async () => [spAlbum]) }
    const s = make({ primary: { albums: vi.fn(async () => []) }, fallback })
    expect(await s.albums('blue')).toEqual([spAlbum])
  })

  it('uses the fallback when MusicBrainz is slow, and keeps it when MusicBrainz answers later', async () => {
    const mb = later()
    const fallback = { albums: vi.fn(async () => [spAlbum]) }
    const s = make({ primary: { albums: vi.fn(() => mb.promise) }, fallback })
    const answer = s.albums('blue')
    expect(await answer).toEqual([spAlbum])
    mb.resolve([mbAlbum])
    expect(fallback.albums).toHaveBeenCalledWith('blue')
  })

  it('takes MusicBrainz when it answers before the slow fallback does', async () => {
    const mb = later()
    const sp = later()
    const s = make({ primary: { albums: vi.fn(() => mb.promise) }, fallback: { albums: vi.fn(() => sp.promise) } })
    const answer = s.albums('blue')
    await new Promise(r => setTimeout(r, 80)) // past slowMs: the fallback is asked
    mb.resolve([mbAlbum])
    expect(await answer).toEqual([mbAlbum])
    sp.resolve([spAlbum])
  })

  it('waits for MusicBrainz when the fallback fails while it is slow', async () => {
    const mb = later()
    const s = make({ primary: { albums: vi.fn(() => mb.promise) }, fallback: { albums: vi.fn(async () => { throw new Error('x') }) } })
    const answer = s.albums('blue')
    await new Promise(r => setTimeout(r, 80))
    mb.resolve([mbAlbum])
    expect(await answer).toEqual([mbAlbum])
  })

  it('fails when both fail, and with no fallback when MusicBrainz fails', async () => {
    const busy = vi.fn(async () => { throw new CatalogBusyError() })
    await expect(make({ primary: { albums: busy }, fallback: { albums: vi.fn(async () => { throw new Error('x') }) } }).albums('blue')).rejects.toThrow()
    await expect(make({ primary: { albums: busy } }).albums('blue')).rejects.toBeInstanceOf(CatalogBusyError)
  })

  it('a search replaced by a newer one is dropped, without asking the fallback', async () => {
    const fallback = { albums: vi.fn(async () => [spAlbum]) }
    const s = make({ primary: { albums: vi.fn(async () => { throw new SupersededError() }) }, fallback })
    await expect(s.albums('blue')).rejects.toBeInstanceOf(SupersededError)
    expect(fallback.albums).not.toHaveBeenCalled()
  })

  it('labels have no fallback when the service has no label search', async () => {
    const s = make({ primary: { labels: vi.fn(async () => []) }, fallback: { albums: vi.fn(), labels: null } })
    expect(await s.labels('blue note')).toEqual([])
  })

  it('answers a repeated search from the stored copy, also in a new session, for a day', async () => {
    const storage = memoryStorage()
    let t = 1_000
    const first = vi.fn(async () => [mbAlbum])
    await createPrimarySearch({ primary: { albums: first }, storage, now: () => t }).albums('Blue ')
    const second = vi.fn(async () => [])
    const again = createPrimarySearch({ primary: { albums: second }, storage, now: () => t })
    expect(await again.albums('blue')).toEqual([mbAlbum])
    expect(second).not.toHaveBeenCalled()
    t += 25 * 60 * 60 * 1000
    await createPrimarySearch({ primary: { albums: second }, storage, now: () => t }).albums('blue')
    expect(second).toHaveBeenCalled()
  })

  it('does not store fallback answers', async () => {
    const storage = memoryStorage()
    const busy = vi.fn(async () => { throw new CatalogBusyError() })
    await createPrimarySearch({ primary: { albums: busy }, fallback: { albums: async () => [spAlbum] }, storage }).albums('blue')
    const mb = vi.fn(async () => [mbAlbum])
    expect(await createPrimarySearch({ primary: { albums: mb }, storage }).albums('blue')).toEqual([mbAlbum])
  })

  it('the stored searches are cleared on sign-out (they show what was searched)', () => {
    expect(USER_DATA_KEYS).toContain(STORE_KEY)
  })
})
