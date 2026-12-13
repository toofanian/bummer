// The page itself must never rubber-band on iOS: only inner scroll panes
// scroll, so overscroll is disabled on <html>/<body>. overflow-x: clip lives
// on #root only: on <html> it propagates to the viewport and made iOS
// standalone size the page shorter than the screen (#201).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8')
const htmlBodyRule = () => css.match(/html,\s*body\s*\{[^}]*\}/)
const rootRule = () => css.match(/#root\s*\{[^}]*\}/)

describe('base styles', () => {
  it('disables overscroll (iOS rubber-band) on html and body', () => {
    expect(htmlBodyRule()).not.toBeNull()
    expect(htmlBodyRule()[0]).toMatch(/overscroll-behavior:\s*none/)
  })

  it('clips horizontal overflow on #root so the page never pans sideways', () => {
    expect(rootRule()).not.toBeNull()
    expect(rootRule()[0]).toMatch(/overflow-x:\s*clip/)
  })

  it('does not set overflow-x on html or body (#201)', () => {
    const rules = css.match(/(^|[\s,}])(html|body)(\s*,\s*(html|body))?\s*\{[^}]*\}/g) || []
    for (const rule of rules) {
      expect(rule).not.toMatch(/overflow-x/)
    }
  })
})
