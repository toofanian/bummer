// Everything tappable gives visible feedback while pressed (#287). One shared
// rule in tailwind.css dims buttons, links, ARIA controls and .cursor-pointer
// elements while :active; components with their own active: style keep it.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const activeRule = () => css.match(/[^{}]*:active[^{}]*\{[^}]*opacity[^}]*\}/)

describe('press feedback (#287)', () => {
  it('has a shared :active rule that dims the pressed element', () => {
    const rule = activeRule()
    expect(rule).not.toBeNull()
    expect(rule[0]).toMatch(/opacity:\s*0\.\d+/)
  })

  it.each([
    'button', 'a[href]', 'select', '.cursor-pointer',
    '[role="button"]', '[role="tab"]', '[role="radio"]', '[role="option"]',
    '[role="menuitem"]', '[role="treeitem"]', '[role="checkbox"]', '[role="switch"]',
  ])('covers %s', target => {
    expect(activeRule()[0]).toContain(target)
  })

  it('leaves disabled controls, sliders, drag handles and own active: styles alone', () => {
    const rule = activeRule()[0]
    expect(rule).toContain(':disabled')
    expect(rule).toContain('[aria-disabled="true"]')
    expect(rule).toContain('[role="slider"]')
    expect(rule).toContain('[aria-roledescription="sortable"]')
    expect(rule).toContain('[class*="active:"]')
  })

  it('does not also dim a row when a control inside it is pressed', () => {
    expect(activeRule()[0]).toMatch(/:has\(/)
  })

  it('is zero-specificity so component classes always win', () => {
    expect(activeRule()[0].trim()).toMatch(/^:where\(/)
  })

  it('turns off the grey iOS tap flash', () => {
    expect(css).toMatch(/-webkit-tap-highlight-color:\s*transparent/)
  })
})
