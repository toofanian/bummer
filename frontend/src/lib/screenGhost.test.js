import { describe, it, expect, afterEach } from 'vitest'
import { captureGhost, mountGhost, removeGhost } from './screenGhost'

function screenEl() {
  const el = document.createElement('div')
  el.innerHTML = `
    <div data-testid="pane" class="pane" style="overflow:auto;height:50px">
      <div style="height:500px">tall</div>
    </div>
    <div data-testid="row" class="row" style="overflow:auto;width:50px">
      <div style="width:500px">wide</div>
    </div>
    <input data-testid="search" />
    <button id="b">Tap</button>`
  document.body.appendChild(el)
  return el
}

afterEach(() => { document.body.innerHTML = '' })

describe('screenGhost', () => {
  it('copies the screen, without test ids or ids, inert and hidden from screen readers', () => {
    const el = screenEl()
    const ghost = captureGhost(el)
    const node = mountGhost(ghost, el)
    expect(node.textContent).toContain('tall')
    expect(node.querySelector('[data-testid]')).toBeNull()
    expect(node.querySelector('#b')).toBeNull()
    expect(node.getAttribute('aria-hidden')).toBe('true')
    expect(node.hasAttribute('inert')).toBe(true)
    expect(node.style.pointerEvents).toBe('none')
    expect(node.style.position).toBe('fixed')
  })

  it('puts back the scroll positions the screen had when it was captured', () => {
    const el = screenEl()
    el.querySelector('.pane').scrollTop = 120
    el.querySelector('.row').scrollLeft = 80
    const ghost = captureGhost(el)
    // The live screen moves on afterwards; the copy keeps the old place.
    el.querySelector('.pane').scrollTop = 0
    const node = mountGhost(ghost, el)
    expect(node.querySelector('.pane').scrollTop).toBe(120)
    expect(node.querySelector('.row').scrollLeft).toBe(80)
  })

  it('keeps what was typed in fields', () => {
    const el = screenEl()
    el.querySelector('input').value = 'miles'
    const node = mountGhost(captureGhost(el), el)
    expect(node.querySelector('input').value).toBe('miles')
  })

  it('shows covers at once: no lazy loading or async decoding in the copy', () => {
    const el = screenEl()
    el.insertAdjacentHTML('beforeend', '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" loading="lazy" decoding="async" alt="">')
    const img = mountGhost(captureGhost(el), el).querySelector('img')
    expect(img.hasAttribute('loading')).toBe(false)
    expect(img.getAttribute('decoding')).toBe('sync')
  })

  it('removes the copy again', () => {
    const el = screenEl()
    const node = mountGhost(captureGhost(el), el)
    expect(document.body.contains(node)).toBe(true)
    removeGhost(node)
    expect(document.body.contains(node)).toBe(false)
    removeGhost(null) // no-op
  })

  it('captures nothing without an element', () => {
    expect(captureGhost(null)).toBeNull()
  })
})
