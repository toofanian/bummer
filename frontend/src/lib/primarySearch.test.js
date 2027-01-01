import { describe, it, expect, vi } from 'vitest'
import { createPrimarySearch, STORE_KEY } from './primarySearch'
import { USER_DATA_KEYS } from '../hooks/useAuth'
import { CatalogBusyError } from './musicbrainz'

vi.mock('../supabaseClient', () => ({ default: {} }))

const mbAlbum = { service_id: 'mb:1', name: 'Blue' }

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

const mb = (over = {}) => ({ albums: vi.fn(async () => [mbAlbum]), artists: vi.fn(async () => []), labels: vi.fn(async () => []), ...over })

describe('createPrimarySearch: MusicBrainz for everyone (#551)', () => {
  it('has no service name (the section is "More music") and searches albums, artists and labels', async () => {
    const primary = mb()
    const s = createPrimarySearch({ primary, storage: memoryStorage() })
    expect(s.name).toBeNull()
    expect(await s.albums('blue')).toEqual([mbAlbum])
    await s.artists('blue')
    await s.labels('blue note')
    expect(primary.labels).toHaveBeenCalledWith('blue note')
  })

  it('passes a busy MusicBrainz on as an error, with nothing else searched', async () => {
    const s = createPrimarySearch({ primary: mb({ albums: vi.fn(async () => { throw new CatalogBusyError() }) }), storage: memoryStorage() })
    await expect(s.albums('blue')).rejects.toBeInstanceOf(CatalogBusyError)
  })

  it('answers a repeated search from the stored copy, also in a new session, for a day', async () => {
    const storage = memoryStorage()
    let t = 1_000
    await createPrimarySearch({ primary: mb(), storage, now: () => t }).albums('Blue ')
    const again = mb({ albums: vi.fn(async () => []) })
    expect(await createPrimarySearch({ primary: again, storage, now: () => t }).albums('blue')).toEqual([mbAlbum])
    expect(again.albums).not.toHaveBeenCalled()
    t += 25 * 60 * 60 * 1000
    await createPrimarySearch({ primary: again, storage, now: () => t }).albums('blue')
    expect(again.albums).toHaveBeenCalled()
  })

  it('does not keep an empty answer', async () => {
    const storage = memoryStorage()
    await createPrimarySearch({ primary: mb({ albums: vi.fn(async () => []) }), storage }).albums('blue')
    expect(await createPrimarySearch({ primary: mb(), storage }).albums('blue')).toEqual([mbAlbum])
  })

  it('the stored searches are cleared on sign-out (they show what was searched)', () => {
    expect(USER_DATA_KEYS).toContain(STORE_KEY)
  })
})
