import { describe, it, expect, vi } from 'vitest'
import { createCoverRasterizer } from './rasterCovers'

// Demo covers are SVG data URIs. An iPhone redraws an SVG <img> every time
// its part of the page is painted, so in previews covers popped in while
// scrolling (#338). Responses swap them for bitmaps drawn once.

const SVG_A = 'data:image/svg+xml;charset=utf-8,%3Csvg%20a%3E'
const SVG_B = 'data:image/svg+xml;charset=utf-8,%3Csvg%20b%3E'

function fakes({ fail = new Set() } = {}) {
  let n = 0
  return {
    loadImage: vi.fn(uri => (fail.has(uri) ? Promise.reject(new Error('bad')) : Promise.resolve({ naturalWidth: 300, naturalHeight: 150 }))),
    makeCanvas: vi.fn((w, h) => ({ w, h, getContext: () => ({ drawImage: vi.fn() }), toBlob: cb => cb({ blob: true }) })),
    toUrl: vi.fn(() => `blob:demo/${++n}`),
  }
}

describe('createCoverRasterizer', () => {
  it('replaces every SVG cover in a response body with a bitmap URL', async () => {
    const f = fakes()
    const r = createCoverRasterizer(f)
    const body = { albums: [{ image_url: SVG_A }, { image_url: SVG_B }, { image_url: SVG_A }], other: 'x' }
    const out = await r.process(body)
    expect(out.albums.map(a => a.image_url)).toEqual(['blob:demo/1', 'blob:demo/2', 'blob:demo/1'])
    expect(out.other).toBe('x')
  })

  it('draws each cover once, at 300px on its long side', async () => {
    const f = fakes()
    const r = createCoverRasterizer(f)
    await r.process({ a: SVG_A })
    await r.process({ a: SVG_A })
    expect(f.loadImage).toHaveBeenCalledTimes(1)
    expect(f.makeCanvas).toHaveBeenCalledWith(300, 150)
  })

  it('reports each bitmap with the SVG it was drawn from, for large views', async () => {
    const onRaster = vi.fn()
    const r = createCoverRasterizer({ ...fakes(), onRaster })
    await r.process({ a: SVG_A })
    expect(onRaster).toHaveBeenCalledWith('blob:demo/1', SVG_A)
  })

  it('keeps the SVG when a cover cannot be drawn', async () => {
    const f = fakes({ fail: new Set([SVG_B]) })
    const r = createCoverRasterizer(f)
    const out = await r.process({ a: SVG_A, b: SVG_B })
    expect(out).toEqual({ a: 'blob:demo/1', b: SVG_B })
  })

  it('leaves bodies without SVG covers untouched', async () => {
    const f = fakes()
    const r = createCoverRasterizer(f)
    const body = { a: 1, b: null }
    expect(await r.process(body)).toBe(body)
    expect(await r.process(null)).toBe(null)
  })

  it('does not wait forever: past the time limit it answers with the SVGs', async () => {
    vi.useFakeTimers()
    const f = { ...fakes(), loadImage: vi.fn(() => new Promise(() => {})) }
    const r = createCoverRasterizer({ ...f, timeoutMs: 1000 })
    const p = r.process({ a: SVG_A })
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toEqual({ a: SVG_A })
    vi.useRealTimers()
  })
})
