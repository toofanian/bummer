// The page itself must never rubber-band on iOS: only inner scroll panes
// scroll, so overscroll on <html>/<body> is disabled in the base styles.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8')

describe('base styles', () => {
  it('disables overscroll (iOS rubber-band) on html and body', () => {
    const rule = css.match(/html,\s*body\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule[0]).toMatch(/overscroll-behavior:\s*none/)
  })

  it('clips horizontal overflow on html and body so the page never pans sideways', () => {
    const rule = css.match(/html,\s*body\s*\{[^}]*\}/)
    expect(rule[0]).toMatch(/overflow-x:\s*clip/)
  })
})
