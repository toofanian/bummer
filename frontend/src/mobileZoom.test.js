import { describe, it, expect } from 'vitest'
import fs from 'fs'

// Issue #101: prevent accidental zoom on mobile.
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf-8')

const viewportContent = (html) =>
  html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/)?.[1] ?? ''

const bodyRule = (css) => css.match(/\bbody\s*\{[^}]+\}/)?.[0] ?? ''

describe('mobile zoom prevention', () => {
  // Issue #201: maximum-scale/user-scalable in the viewport made iOS size the
  // page shorter than the screen (gap under the bottom tab bar). touch-action
  // below is what stops double-tap zoom; pinch zoom is allowed again.
  it('app.html viewport does not lock scale (it breaks iOS page height)', () => {
    const content = viewportContent(read('../app.html'))
    expect(content).toMatch(/width=device-width/)
    expect(content).toMatch(/initial-scale=1(\.0)?\b/)
    expect(content).not.toMatch(/maximum-scale/)
    expect(content).not.toMatch(/user-scalable/)
    // keep existing safe-area support
    expect(content).toMatch(/viewport-fit=cover/)
  })

  it('app body uses touch-action: manipulation to disable double-tap zoom', () => {
    expect(bodyRule(read('./tailwind.css'))).toMatch(/touch-action:\s*manipulation/)
  })

  it('landing body uses touch-action: manipulation but keeps pinch zoom', () => {
    expect(bodyRule(read('./landing.css'))).toMatch(/touch-action:\s*manipulation/)
    expect(viewportContent(read('../landing.html'))).not.toMatch(/user-scalable=no/)
  })
})
