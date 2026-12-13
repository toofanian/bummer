import { describe, it, expect } from 'vitest'
import fs from 'fs'

// Issue #101: prevent accidental zoom on mobile.
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf-8')

const viewportContent = (html) =>
  html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/)?.[1] ?? ''

const bodyRule = (css) => css.match(/\bbody\s*\{[^}]+\}/)?.[0] ?? ''

describe('mobile zoom prevention', () => {
  it('app.html viewport disables pinch zoom (honoured by Android, ignored by iOS Safari)', () => {
    const content = viewportContent(read('../app.html'))
    expect(content).toMatch(/maximum-scale=1(\.0)?\b/)
    expect(content).toMatch(/user-scalable=no/)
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
