// The page itself must never rubber-band on iOS: only inner scroll panes
// scroll. The containment lives on the app root (#root), not on <html>/<body>:
// rules on html/body made iOS size the page shorter than the screen (#201).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8')
const rootRule = () => css.match(/#root\s*\{[^}]*\}/)

describe('base styles', () => {
  it('disables overscroll (iOS rubber-band) on #root', () => {
    expect(rootRule()).not.toBeNull()
    expect(rootRule()[0]).toMatch(/overscroll-behavior:\s*none/)
  })

  it('clips horizontal overflow on #root so the page never pans sideways', () => {
    expect(rootRule()[0]).toMatch(/overflow-x:\s*clip/)
  })

  it('does not put overscroll or overflow rules on html/body (#201)', () => {
    const htmlBodyRules = css.match(/(^|[\s,}])(html|body)(\s*,\s*(html|body))?\s*\{[^}]*\}/g) || []
    for (const rule of htmlBodyRules) {
      expect(rule).not.toMatch(/overscroll-behavior|overflow-x/)
    }
  })
})
