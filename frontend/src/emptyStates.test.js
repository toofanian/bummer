// Empty-state lines read the same everywhere (polish pass, Dec 2026): plain
// dim text in sentence case ending in a full stop, never italic, and no
// how-to copy. The Library, Settings and search already did this; these
// spots were the odd ones out.
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const read = file => fs.readFileSync(path.resolve(import.meta.dirname, 'components', file), 'utf-8')

const EMPTY_LINES = {
  'HomePage.jsx': ['Nothing here yet.'],
  'DigestView.jsx': ['No changes recorded yet.', 'No listening history yet.'],
  'NowPlayingPane.jsx': ['Nothing playing.', 'Track list unavailable.'],
  'FolderManagerPage.jsx': ['No folders yet.'],
}

describe('empty states', () => {
  for (const [file, lines] of Object.entries(EMPTY_LINES)) {
    it(`${file}: plain, not italic`, () => {
      const src = read(file)
      for (const line of lines) {
        expect(src.includes(line), line).toBe(true)
        // The element holding the line has no italic class.
        const open = src.lastIndexOf('<', src.indexOf(line))
        expect(src.slice(open, src.indexOf(line)), line).not.toMatch(/\bitalic\b/)
      }
    })
  }

  it('the folder list has no how-to line', () => {
    const src = read('FolderManagerPage.jsx')
    expect(src).not.toContain('create one to organize collections')
  })
})
