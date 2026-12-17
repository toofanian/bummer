import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enablePressFeedback, PRESS_DELAY_MS, TAP_FLASH_MS } from './pressFeedback'

// Press feedback (#287) used CSS :active. On iPhone, :active lands the moment a
// finger touches a tile, before Safari knows the touch is a scroll, so every
// scroll that started on a tile flashed it (#338). Presses are now tracked
// here: a touch only shows as pressed once it has held still for a moment,
// like iOS's own lists, and a scroll cancels it before it shows.

function fire(target, type, props = {}) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(e, { pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, ...props })
  target.dispatchEvent(e)
  return e
}

const pressed = el => el.hasAttribute('data-pressed')

describe('enablePressFeedback', () => {
  let stop, row, tile, cover

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="row"><div id="tile" class="cursor-pointer"><img id="cover"></div></div>'
    row = document.getElementById('row')
    tile = document.getElementById('tile')
    cover = document.getElementById('cover')
    stop = enablePressFeedback(document)
  })

  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  it('does not mark a touch as pressed straight away', () => {
    fire(cover, 'pointerdown')
    expect(pressed(tile)).toBe(false)
  })

  it('marks the touched element and its ancestors once the touch holds still', () => {
    fire(cover, 'pointerdown')
    vi.advanceTimersByTime(PRESS_DELAY_MS)
    expect(pressed(cover)).toBe(true)
    expect(pressed(tile)).toBe(true)
    expect(pressed(row)).toBe(true)
  })

  it('never shows a press when the touch turns into a scroll (pointercancel)', () => {
    fire(cover, 'pointerdown')
    fire(cover, 'pointercancel')
    vi.advanceTimersByTime(PRESS_DELAY_MS * 2)
    expect(pressed(tile)).toBe(false)
  })

  it('never shows a press when the finger moves past the slop', () => {
    fire(cover, 'pointerdown', { clientY: 10 })
    fire(cover, 'pointermove', { clientY: 30 })
    vi.advanceTimersByTime(PRESS_DELAY_MS * 2)
    expect(pressed(tile)).toBe(false)
  })

  it('keeps a small wobble as a press', () => {
    fire(cover, 'pointerdown', { clientY: 10 })
    fire(cover, 'pointermove', { clientY: 13 })
    vi.advanceTimersByTime(PRESS_DELAY_MS)
    expect(pressed(tile)).toBe(true)
  })

  it('clears a press that is already showing when a scroll starts', () => {
    fire(cover, 'pointerdown')
    vi.advanceTimersByTime(PRESS_DELAY_MS)
    fire(document, 'scroll', {})
    expect(pressed(tile)).toBe(false)
  })

  it('still flashes the press on a quick tap', () => {
    fire(cover, 'pointerdown')
    vi.advanceTimersByTime(30)
    fire(cover, 'pointerup')
    expect(pressed(tile)).toBe(true)
    vi.advanceTimersByTime(TAP_FLASH_MS)
    expect(pressed(tile)).toBe(false)
  })

  it('releases a held press on lift', () => {
    fire(cover, 'pointerdown')
    vi.advanceTimersByTime(PRESS_DELAY_MS)
    fire(cover, 'pointerup')
    expect(pressed(tile)).toBe(false)
  })

  it('ignores the touch that stops a momentum scroll', () => {
    fire(document, 'scroll', {})
    vi.advanceTimersByTime(20)
    fire(cover, 'pointerdown')
    vi.advanceTimersByTime(PRESS_DELAY_MS * 2)
    expect(pressed(tile)).toBe(false)
  })

  it('presses at once with a mouse', () => {
    fire(cover, 'pointerdown', { pointerType: 'mouse' })
    expect(pressed(tile)).toBe(true)
    fire(cover, 'pointerup', { pointerType: 'mouse' })
    expect(pressed(tile)).toBe(false)
  })

  it('ignores right clicks and second fingers', () => {
    fire(cover, 'pointerdown', { pointerType: 'mouse', button: 2 })
    expect(pressed(tile)).toBe(false)
    fire(cover, 'pointerdown', { isPrimary: false })
    vi.advanceTimersByTime(PRESS_DELAY_MS)
    expect(pressed(tile)).toBe(false)
  })

  it('stops listening when disposed', () => {
    stop()
    fire(cover, 'pointerdown', { pointerType: 'mouse' })
    expect(pressed(tile)).toBe(false)
    stop = () => {}
  })
})
