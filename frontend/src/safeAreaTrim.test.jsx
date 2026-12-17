// The phone layout should use only the space iOS reserves, not more (#266).
// The bars stacked on the bottom tab bar sit 14px into the home-indicator
// inset (--tab-bar-inset), and the header adds no padding beyond the
// status-bar inset. jsdom has no layout, so these pin the styles.
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { render } from '@testing-library/react'
import BottomTabBar from './components/BottomTabBar'
import MiniPlaybackBar from './components/MiniPlaybackBar'

const css = fs.readFileSync(path.join(__dirname, 'tailwind.css'), 'utf8')

describe('safe-area trim (#266)', () => {
  // The whole phone screen is shifted up 8px (#352): the top uses 8px of the
  // status-bar inset, and the tab bar keeps 8px more clear of the curved
  // bottom (14px trim became 6px).
  it('defines --tab-bar-inset as the home-indicator inset minus 6px, never below 0', () => {
    expect(css).toMatch(/--tab-bar-inset:\s*max\(0px,\s*calc\(env\(safe-area-inset-bottom,\s*0px\)\s*-\s*6px\)\)/)
  })

  it('defines --app-top-inset as the status-bar inset minus 8px, never below 0', () => {
    expect(css).toMatch(/--app-top-inset:\s*max\(0px,\s*calc\(env\(safe-area-inset-top,\s*0px\)\s*-\s*8px\)\)/)
  })

  it('paints the page-bar status strip only as tall as the top padding', () => {
    const rule = css.match(/\.app:has\(\.page-bar\)\s*\{[^}]*\}/)
    expect(rule[0]).toMatch(/background-size:\s*100% var\(--app-top-inset\)/)
  })

  it('the bottom tab bar uses --tab-bar-inset, not the full inset', () => {
    const { container } = render(<BottomTabBar activeTab="home" onTabChange={() => {}} />)
    const nav = container.querySelector('nav')
    expect(nav.style.height).toContain('var(--tab-bar-inset)')
    expect(nav.className).toMatch(/pb-\[var\(--tab-bar-inset\)\]/)
    expect(nav.className).not.toMatch(/safe-area-inset-bottom/)
  })

  it('the mini player sits on the tab bar using --tab-bar-inset', () => {
    const { getByTestId } = render(
      <MiniPlaybackBar state={{ is_playing: true, track: { name: 'A', artists: ['B'] }, device: { name: 'Mac', type: 'Computer' } }} onPlayPause={() => {}} onExpand={() => {}} />
    )
    const bar = getByTestId('mini-playback-bar')
    expect(bar.style.bottom).toContain('50px')
    expect(bar.style.bottom).toContain('var(--tab-bar-inset)')
  })
})

describe('demo badge on iPhone (#266)', () => {
  it('hangs below the status bar so it can be tapped in the home-screen app', () => {
    const src = fs.readFileSync(path.join(__dirname, 'demo', 'install.js'), 'utf8')
    expect(src).toMatch(/top:env\(safe-area-inset-top,\s*0px\)/)
    expect(src).not.toMatch(/position:fixed;top:0;/)
  })
})

describe('iOS 26 home-screen launch gap', () => {
  it('sizes the page to the full screen in standalone mode', () => {
    expect(css).toMatch(/@media \(display-mode: standalone\)[\s\S]*--app-height:\s*min\(100lvh,\s*calc\(100dvh \+ env\(safe-area-inset-top, 0px\)\)\)/)
    expect(css).toMatch(/html \{ min-height: min\(100lvh, calc\(100% \+ env\(safe-area-inset-top, 0px\)\)\); \}/)
    expect(css).toMatch(/#root \{\s*height: var\(--app-height\);/)
  })
})
