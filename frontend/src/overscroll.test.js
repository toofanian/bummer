// The page must not pan sideways, and only inner scroll panes scroll. Both
// rules live on the app root (#root), never on <html>/<body>: either property
// there (overscroll-behavior or overflow-x) made iOS standalone size the page
// shorter than the screen, leaving a gap under the tab bar (#201).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8')
const rootRule = () => css.match(/#root\s*\{[^}]*\}/)

describe('base styles', () => {
  it('disables overscroll on #root', () => {
    expect(rootRule()).not.toBeNull()
    expect(rootRule()[0]).toMatch(/overscroll-behavior:\s*none/)
  })

  it('clips horizontal overflow on #root so the page never pans sideways', () => {
    expect(rootRule()[0]).toMatch(/overflow-x:\s*clip/)
  })

  // Mouse and trackpad screens are the one exception (#377): there html stops
  // scrolls from carrying on to a page the app is embedded in. Phones (coarse
  // pointers, iOS standalone included) never get it.
  const FINE = /@media \(pointer: fine\) \{ html \{ overscroll-behavior: none; \} \}/

  it('stops overscroll on html only for mouse and trackpad screens (#377)', () => {
    expect(css).toMatch(FINE)
  })

  it('sets neither overscroll-behavior nor overflow-x on html or body (#201)', () => {
    const rules = css.replace(FINE, '').match(/(^|[\s,}])(html|body)(\s*,\s*(html|body))?\s*\{[^}]*\}/g) || []
    for (const rule of rules) {
      expect(rule).not.toMatch(/overscroll-behavior|overflow-x/)
    }
  })
})
