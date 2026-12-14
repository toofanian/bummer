import { describe, it, expect, afterEach } from 'vitest'
import { findScrollParent, isRootScroller, offsetWithin } from './scrollParent'

afterEach(() => { document.body.innerHTML = '' })

function build(html) {
  document.body.innerHTML = html
  return document.getElementById('target')
}

describe('findScrollParent', () => {
  it('returns the nearest ancestor that scrolls vertically', () => {
    const target = build(`
      <div id="outer" style="overflow-y: auto">
        <div id="inner" style="overflow-y: scroll">
          <div><div id="target"></div></div>
        </div>
      </div>`)
    expect(findScrollParent(target).id).toBe('inner')
  })

  it('skips ancestors that only clip or scroll sideways', () => {
    const target = build(`
      <div id="scroller" style="overflow-y: auto">
        <div style="overflow: hidden"><div style="overflow-x: auto"><div id="target"></div></div></div>
      </div>`)
    expect(findScrollParent(target).id).toBe('scroller')
  })

  it('prefers an ancestor that actually overflows over a wrapper that only looks scrollable', () => {
    const target = build(`
      <div id="scroller" style="overflow-y: auto">
        <div id="wrapper" style="overflow-x: hidden; overflow-y: auto"><div id="target"></div></div>
      </div>`)
    const scroller = document.getElementById('scroller')
    const wrapper = document.getElementById('wrapper')
    Object.defineProperty(scroller, 'clientHeight', { value: 400 })
    Object.defineProperty(scroller, 'scrollHeight', { value: 5000 })
    Object.defineProperty(wrapper, 'clientHeight', { value: 5000 })
    Object.defineProperty(wrapper, 'scrollHeight', { value: 5000 })
    expect(findScrollParent(target).id).toBe('scroller')
  })

  it('falls back to the document scroller', () => {
    const target = build('<div><div id="target"></div></div>')
    const root = findScrollParent(target)
    expect(isRootScroller(root)).toBe(true)
  })
})

describe('offsetWithin', () => {
  it('adds the scroller offset to the distance between the two tops', () => {
    const scroller = document.createElement('div')
    const el = document.createElement('div')
    scroller.getBoundingClientRect = () => ({ top: 100 })
    el.getBoundingClientRect = () => ({ top: 160 })
    Object.defineProperty(scroller, 'scrollTop', { value: 500 })
    expect(offsetWithin(el, scroller)).toBe(560)
  })
})
