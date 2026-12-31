import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useLabelLogos, labelRefs } from './useLabelLogos'

const ALBUMS = [
  { service_id: 'a1', artists: ['A'], label: 'Warp Records' },
  { service_id: 'a2', artists: ['B'], label: 'Sub Pop' },
  { service_id: 'a3', artists: ['C'], label: 'Sub Pop' },
  { service_id: 'a4', artists: ['D'], label: null },
  { service_id: 'a5', artists: ['E'], label: 'E' },
]

afterEach(() => vi.useRealTimers())

describe('labelRefs', () => {
  it('lists real labels only, most albums first', () => {
    expect(labelRefs(ALBUMS, {})).toEqual([
      { key: 'sub pop', name: 'Sub Pop' },
      { key: 'warp', name: 'Warp Records' },
    ])
  })
})

describe('useLabelLogos', () => {
  it('does nothing until enabled', () => {
    const fetchLogos = vi.fn()
    renderHook(() => useLabelLogos({ enabled: false, albums: ALBUMS, aliases: {}, fetchLogos }))
    expect(fetchLogos).not.toHaveBeenCalled()
  })

  it('fetches logos for the labels and returns them by key', async () => {
    const fetchLogos = vi.fn().mockResolvedValue({
      label_logos: { 'sub pop': { url: 'https://l/s.png', dark: false }, warp: null },
      pending: 0,
    })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos }))
    await waitFor(() => expect(result.current['sub pop']).toEqual({ url: 'https://l/s.png', dark: false }))
    expect(fetchLogos).toHaveBeenCalledTimes(1)
    expect(fetchLogos).toHaveBeenCalledWith([{ key: 'sub pop', name: 'Sub Pop' }, { key: 'warp', name: 'Warp Records' }])
  })

  it('does not ask again for labels already being looked up when the library changes mid-lookup', async () => {
    let answer
    const fetchLogos = vi.fn()
      .mockImplementationOnce(() => new Promise(r => { answer = r }))
      .mockResolvedValue({ label_logos: { 'ninja tune': null }, pending: 0 })
    const aliases = {}
    const { result, rerender } = renderHook(
      ({ albums }) => useLabelLogos({ enabled: true, albums, aliases, fetchLogos, retryMs: 1 }),
      { initialProps: { albums: ALBUMS } },
    )
    await waitFor(() => expect(fetchLogos).toHaveBeenCalledTimes(1))
    // The library reloads (a new array, one more label) before the answer.
    rerender({ albums: [...ALBUMS, { service_id: 'a6', artists: ['F'], label: 'Ninja Tune' }] })
    answer({ label_logos: { 'sub pop': { url: 'https://l/s.png', dark: false }, warp: null }, pending: 0 })
    await waitFor(() => expect(result.current['sub pop']).toEqual({ url: 'https://l/s.png', dark: false }))
    await new Promise(r => setTimeout(r, 20))
    // Only the new label is asked for, once.
    expect(fetchLogos).toHaveBeenCalledTimes(2)
    expect(fetchLogos.mock.calls[1][0]).toEqual([{ key: 'ninja tune', name: 'Ninja Tune' }])
  })

  it('asks again for the labels still pending, while each round makes progress', async () => {
    const fetchLogos = vi.fn()
      .mockResolvedValueOnce({ label_logos: { 'sub pop': null }, pending: 1 })
      .mockResolvedValueOnce({ label_logos: { warp: { url: 'https://l/w.png', dark: true } }, pending: 0 })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos, retryMs: 1 }))
    await waitFor(() => expect(result.current.warp).toEqual({ url: 'https://l/w.png', dark: true }))
    expect(fetchLogos).toHaveBeenCalledTimes(2)
    expect(fetchLogos.mock.calls[1][0]).toEqual([{ key: 'warp', name: 'Warp Records' }])
  })

  it('backs off and asks again after a round that finds nothing, then gives up', async () => {
    const fetchLogos = vi.fn().mockResolvedValue({ label_logos: {}, pending: 2 })
    renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos, retryMs: 1, backoffMs: [2, 4] }))
    await waitFor(() => expect(fetchLogos).toHaveBeenCalledTimes(3))
    await new Promise(r => setTimeout(r, 30))
    expect(fetchLogos).toHaveBeenCalledTimes(3)
  })

  it('retries after an error and picks up where it left off', async () => {
    const fetchLogos = vi.fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ label_logos: { 'sub pop': null, warp: { url: 'https://l/w.png', dark: false } }, pending: 0 })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos, retryMs: 1, backoffMs: [2] }))
    await waitFor(() => expect(result.current.warp).toEqual({ url: 'https://l/w.png', dark: false }))
    expect(fetchLogos).toHaveBeenCalledTimes(2)
  })

  it('answers "no logo" for every label once every try has failed', async () => {
    // Unanswered labels show a blank tile; giving up lets them show covers.
    const fetchLogos = vi.fn().mockRejectedValue(new Error('down'))
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos, backoffMs: [] }))
    await waitFor(() => expect(result.current).toEqual({ 'sub pop': null, warp: null }))
    expect(fetchLogos).toHaveBeenCalledTimes(1)
  })

  it('answers "no logo" for the labels still pending once it gives up', async () => {
    const fetchLogos = vi.fn()
      .mockResolvedValueOnce({ label_logos: { warp: { url: 'https://l/w.png', dark: false } }, pending: 1 })
      .mockResolvedValue({ label_logos: {}, pending: 1 })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, fetchLogos, retryMs: 1, backoffMs: [2] }))
    await waitFor(() => expect(result.current).toEqual({ warp: { url: 'https://l/w.png', dark: false }, 'sub pop': null }))
  })

  it('returns the seeded answers at once and asks only for the rest', async () => {
    const seed = { 'sub pop': { url: 'https://l/s.png', dark: false } }
    const fetchLogos = vi.fn().mockResolvedValue({ label_logos: { warp: null }, pending: 0 })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, seed, fetchLogos }))
    expect(result.current['sub pop']).toEqual({ url: 'https://l/s.png', dark: false })
    await waitFor(() => expect(result.current).toHaveProperty('warp', null))
    expect(fetchLogos).toHaveBeenCalledTimes(1)
    expect(fetchLogos).toHaveBeenCalledWith([{ key: 'warp', name: 'Warp Records' }])
  })

  it('looks up seeded labels due a refresh quietly, keeping what they show (#444)', async () => {
    const seed = { 'sub pop': null, warp: null }
    const fetchLogos = vi.fn().mockResolvedValue({ label_logos: { warp: { url: 'https://l/w.png', dark: false } }, pending: 0 })
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, seed, refresh: ['warp'], fetchLogos }))
    await waitFor(() => expect(fetchLogos).toHaveBeenCalledTimes(1))
    expect(fetchLogos).toHaveBeenCalledWith([{ key: 'warp', name: 'Warp Records' }])
    await new Promise(r => setTimeout(r, 20))
    // The new logo is saved for the next open; this one keeps the cover.
    expect(result.current).toEqual(seed)
    expect(fetchLogos).toHaveBeenCalledTimes(1)
  })

  it('does not blank a seeded label when its refresh gives up', async () => {
    const seed = { 'sub pop': null, warp: { url: 'https://l/w.png', dark: false } }
    const fetchLogos = vi.fn().mockRejectedValue(new Error('down'))
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, seed, refresh: ['sub pop'], fetchLogos, backoffMs: [] }))
    await waitFor(() => expect(fetchLogos).toHaveBeenCalledTimes(1))
    await new Promise(r => setTimeout(r, 20))
    expect(result.current).toEqual(seed)
  })

  it('warms the seeded logo images before the tab opens', async () => {
    const made = []
    const RealImage = globalThis.Image
    globalThis.Image = class { constructor() { made.push(this) } }
    try {
      const seed = { 'sub pop': { url: 'https://l/warm-s.png', dark: false }, warp: null }
      renderHook(() => useLabelLogos({ enabled: false, albums: ALBUMS, aliases: {}, seed, fetchLogos: vi.fn(), warmDelayMs: 0 }))
      await waitFor(() => expect(made.map(i => i.src)).toEqual(['https://l/warm-s.png']))
    } finally {
      globalThis.Image = RealImage
    }
  })

  it('asks for nothing when the seed answers every label, a miss included', async () => {
    const seed = { 'sub pop': { url: 'https://l/s.png', dark: false }, warp: null }
    const fetchLogos = vi.fn()
    const { result } = renderHook(() => useLabelLogos({ enabled: true, albums: ALBUMS, aliases: {}, seed, fetchLogos }))
    expect(result.current).toEqual(seed)
    await new Promise(r => setTimeout(r, 20))
    expect(fetchLogos).not.toHaveBeenCalled()
  })
})
