import { describe, it, expect } from 'vitest'
import { crc32, storeZip } from './zip'

const u32 = (b, at) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0
const u16 = (b, at) => b[at] | (b[at + 1] << 8)

describe('storeZip (#442, demo export)', () => {
  it('computes CRC-32', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686)
  })

  it('writes an uncompressed zip with each file and a central directory', () => {
    const bytes = storeZip([
      { name: 'a.csv', text: 'title\nOK Computer\n' },
      { name: 'export.json', text: '{"albums":[]}' },
    ])
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(u32(bytes, 0)).toBe(0x04034b50)
    // End of central directory: last 22 bytes, two entries.
    const end = bytes.length - 22
    expect(u32(bytes, end)).toBe(0x06054b50)
    expect(u16(bytes, end + 10)).toBe(2)
    const cd = u32(bytes, end + 16)
    expect(u32(bytes, cd)).toBe(0x02014b50)
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('a.csv')
    expect(text).toContain('OK Computer')
    expect(text).toContain('{"albums":[]}')
  })
})
