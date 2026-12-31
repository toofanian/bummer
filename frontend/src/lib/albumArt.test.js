import { describe, it, expect } from 'vitest'
import { albumArt, albumArtProps } from './albumArt'

const HASH = '6c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
const big = `https://i.scdn.co/image/ab67616d0000b273${HASH}`
const mid = `https://i.scdn.co/image/ab67616d00001e02${HASH}`
const small = `https://i.scdn.co/image/ab67616d00004851${HASH}`

describe('albumArt', () => {
  it('rewrites a Spotify cover to the requested size', () => {
    expect(albumArt(big, 64)).toBe(small)
    expect(albumArt(big, 300)).toBe(mid)
    expect(albumArt(small, 640)).toBe(big)
  })

  it('leaves other URLs alone', () => {
    const apple = 'https://is1-ssl.mzstatic.com/image/thumb/x/640x640bb.jpg'
    const data = 'data:image/svg+xml;charset=utf-8,%3Csvg%3E'
    expect(albumArt(apple, 64)).toBe(apple)
    const unknownSize = `https://i.scdn.co/image/ab67616d0000abcd${HASH}`
    expect(albumArt(unknownSize, 64)).toBe(unknownSize)
    expect(albumArt(data, 64)).toBe(data)
  })

  it('passes through empty values', () => {
    expect(albumArt(null, 64)).toBe(null)
    expect(albumArt(undefined, 64)).toBe(undefined)
  })
})

describe('albumArt for artist photos', () => {
  const a640 = `https://i.scdn.co/image/ab6761610000e5eb${HASH}`
  const a320 = `https://i.scdn.co/image/ab67616100005174${HASH}`
  const a160 = `https://i.scdn.co/image/ab6761610000f178${HASH}`
  it('rewrites to the closest size that is not smaller', () => {
    expect(albumArt(a640, 64)).toBe(a160)
    expect(albumArt(a640, 300)).toBe(a320)
    expect(albumArt(a160, 640)).toBe(a640)
  })
  it('builds a srcset of the artist sizes', () => {
    expect(albumArtProps(a640, 40).srcSet).toBe(`${a160} 160w, ${a320} 320w, ${a640} 640w`)
  })
})

describe('albumArtProps', () => {
  it('offers all three Spotify sizes and lets the browser pick for the display size', () => {
    expect(albumArtProps(big, 44)).toEqual({
      src: mid,
      srcSet: `${small} 64w, ${mid} 300w, ${big} 640w`,
      sizes: '44px',
    })
  })

  it('falls back to the 640px cover for large art', () => {
    expect(albumArtProps(big, 320).src).toBe(big)
  })

  it('accepts a CSS sizes value', () => {
    expect(albumArtProps(big, '33vw').sizes).toBe('33vw')
    expect(albumArtProps(big, '33vw').src).toBe(mid)
  })

  it('returns a plain src for other URLs', () => {
    const apple = 'https://is1-ssl.mzstatic.com/image/thumb/x/640x640bb.jpg'
    expect(albumArtProps(apple, 44)).toEqual({ src: apple })
    expect(albumArtProps(null, 44)).toEqual({ src: null })
  })
})

describe('albumArtProps with a size cap (#338)', () => {
  it('leaves sizes above the cap out of the srcset, so a phone grid never decodes 640px covers', () => {
    const p = albumArtProps(big, '33vw', 300)
    expect(p.src).toBe(mid)
    expect(p.srcSet).toBe(`${small} 64w, ${mid} 300w`)
    expect(p.sizes).toBe('33vw')
  })

  it('keeps the closest artist size at or above the cap', () => {
    const a640 = `https://i.scdn.co/image/ab6761610000e5eb${HASH}`
    const a320 = `https://i.scdn.co/image/ab67616100005174${HASH}`
    const a160 = `https://i.scdn.co/image/ab6761610000f178${HASH}`
    const p = albumArtProps(a640, '33vw', 300)
    expect(p.src).toBe(a320)
    expect(p.srcSet).toBe(`${a160} 160w, ${a320} 320w`)
  })

  it('leaves other URLs alone', () => {
    expect(albumArtProps('data:image/png;base64,xx', '33vw', 300)).toEqual({ src: 'data:image/png;base64,xx' })
  })
})

describe('full-size art for downscaled covers', () => {
  it('large views get the registered full-size art; small ones keep the bitmap', async () => {
    const { registerFullSize } = await import('./albumArt')
    registerFullSize('blob:demo/9', 'data:image/svg+xml;charset=utf-8,big')
    expect(albumArt('blob:demo/9', 640)).toBe('data:image/svg+xml;charset=utf-8,big')
    expect(albumArt('blob:demo/9', 300)).toBe('blob:demo/9')
    expect(albumArt('blob:other', 640)).toBe('blob:other')
  })
})

describe('Cover Art Archive covers (#397)', () => {
  const caa = s => `https://coverartarchive.org/release-group/abc/front-${s}`

  it('albumArt picks the smallest size at least as big', () => {
    expect(albumArt(caa(500), 200)).toBe(caa(250))
    expect(albumArt(caa(500), 640)).toBe(caa(1200))
    expect(albumArt(caa(250), 400)).toBe(caa(500))
  })

  it('albumArtProps gives grid tiles 250 and 500, capped like Spotify covers', () => {
    expect(albumArtProps(caa(500), 200, 500)).toEqual({
      src: caa(250),
      srcSet: `${caa(250)} 250w, ${caa(500)} 500w`,
      sizes: '200px',
    })
  })
})
