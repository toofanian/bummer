import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import BottomSheet from './BottomSheet'

describe('BottomSheet', () => {
  it('has a drag bar and a centered title, and no close or done button', () => {
    render(<BottomSheet title="Tags" onClose={() => {}}><p>body</p></BottomSheet>)
    const sheet = screen.getByRole('dialog', { name: 'Tags' })
    expect(screen.getByTestId('sheet-grabber')).toBeInTheDocument()
    expect(sheet).toHaveTextContent('body')
    expect(screen.queryByRole('button', { name: /close|done/i })).not.toBeInTheDocument()
  })

  it('starts at the given top offset', () => {
    render(<BottomSheet title="Tags" top={120} onClose={() => {}}>x</BottomSheet>)
    expect(screen.getByRole('dialog')).toHaveStyle({ top: '120px' })
  })

  it('covers the whole page, above the sheet too, with a layer that blocks touches and drags', () => {
    render(<BottomSheet title="Tags" top={120} onClose={() => {}}>x</BottomSheet>)
    const scrim = screen.getByTestId('sheet-scrim')
    expect(scrim).toHaveClass('inset-0', 'touch-none')
    const move = new Event('touchmove', { bubbles: true, cancelable: true })
    scrim.dispatchEvent(move)
    expect(move.defaultPrevented).toBe(true)
    const onSheet = new Event('touchmove', { bubbles: true, cancelable: true })
    screen.getByText('x').dispatchEvent(onSheet)
    expect(onSheet.defaultPrevented).toBe(true)
  })

  it('lets a finger scroll a list inside the body that scrolls on its own (#410)', () => {
    render(
      <BottomSheet title="Tags" onClose={() => {}}>
        <div data-testid="list" style={{ overflowY: 'auto' }}><p>row</p></div>
      </BottomSheet>
    )
    const list = screen.getByTestId('list')
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 600 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 200 })
    const move = new Event('touchmove', { bubbles: true, cancelable: true })
    screen.getByText('row').dispatchEvent(move)
    expect(move.defaultPrevented).toBe(false)
  })

  it('still blocks a drag on a list inside the body that has nothing to scroll', () => {
    render(
      <BottomSheet title="Tags" onClose={() => {}}>
        <div data-testid="list" style={{ overflowY: 'auto' }}><p>row</p></div>
      </BottomSheet>
    )
    const move = new Event('touchmove', { bubbles: true, cancelable: true })
    screen.getByText('row').dispatchEvent(move)
    expect(move.defaultPrevented).toBe(true)
  })

  it('lets a sideways drag through to a row that scrolls sideways, like the filter tabs (#439)', () => {
    render(
      <BottomSheet title="Filter" onClose={() => {}}>
        <div data-testid="pager" style={{ overflowX: 'auto' }}><p>page</p></div>
      </BottomSheet>
    )
    const pager = screen.getByTestId('pager')
    Object.defineProperty(pager, 'scrollWidth', { configurable: true, value: 1600 })
    Object.defineProperty(pager, 'clientWidth', { configurable: true, value: 400 })
    const move = new Event('touchmove', { bubbles: true, cancelable: true })
    screen.getByText('page').dispatchEvent(move)
    expect(move.defaultPrevented).toBe(false)
  })

  // A touch event at (x, y), as iOS sends it.
  function touch(type, el, x, y) {
    const e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'touches', { value: [{ clientX: x, clientY: y }] })
    el.dispatchEvent(e)
    return e
  }

  function pagerWithShortPage() {
    render(
      <BottomSheet title="Release notes" onClose={() => {}}>
        <div data-testid="pager" style={{ overflowX: 'auto' }}>
          <div style={{ overflowY: 'auto' }}><p>short page</p></div>
        </div>
      </BottomSheet>
    )
    const pager = screen.getByTestId('pager')
    Object.defineProperty(pager, 'scrollWidth', { configurable: true, value: 1200 })
    Object.defineProperty(pager, 'clientWidth', { configurable: true, value: 400 })
    return screen.getByText('short page')
  }

  it('blocks an up-and-down drag on a short page of a sideways pager, so the app behind stays put (#482)', () => {
    const page = pagerWithShortPage()
    touch('touchstart', page, 200, 300)
    expect(touch('touchmove', page, 202, 260).defaultPrevented).toBe(true)
    expect(touch('touchmove', page, 205, 200).defaultPrevented).toBe(true)
  })

  it('still lets a sideways drag on that page through to the pager (#482)', () => {
    const page = pagerWithShortPage()
    touch('touchstart', page, 200, 300)
    expect(touch('touchmove', page, 150, 302).defaultPrevented).toBe(false)
  })

  it('a tall sheet runs from its top to the bottom and slides up from off screen (#439)', () => {
    render(<BottomSheet title="Filter" tall top="12px" onClose={() => {}}>x</BottomSheet>)
    const sheet = screen.getByRole('dialog')
    expect(sheet).toHaveStyle({ top: '12px', bottom: '0px' })
    expect(sheet.style.transform).toBe('translateY(100%)')
    expect(sheet.style.opacity).not.toBe('0')
  })

  it('closes on a tap outside', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes when dragged down far enough, not on a short drag', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    const grabber = screen.getByTestId('sheet-drag-area')
    fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 130, pointerId: 1 })
    fireEvent.pointerUp(grabber, { clientY: 130, pointerId: 1 })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 260, pointerId: 1 })
    fireEvent.pointerUp(grabber, { clientY: 260, pointerId: 1 })
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes on Escape', async () => {
    const onClose = vi.fn()
    render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    fireEvent.keyDown(document, { key: 'Escape' })
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('after a pick (open false) holds a moment, slides down, then calls onClose', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<BottomSheet title="Tags" onClose={onClose}>x</BottomSheet>)
    rerender(<BottomSheet title="Tags" open={false} onClose={onClose}>x</BottomSheet>)
    expect(onClose).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(screen.getByRole('dialog').style.transform).toBe('translateY(100%)'))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('slides up from the bottom in one motion, without a separate fade (#332)', () => {
    render(<BottomSheet title="Devices" onClose={() => {}}>x</BottomSheet>)
    const sheet = screen.getByRole('dialog')
    expect(sheet.style.opacity).not.toBe('0')
    expect(sheet.style.transform).toBe('translateY(100%)')
    expect(sheet.style.transition).not.toContain('opacity')
  })

  it('glides to a new height when its contents change after it is open (#332)', async () => {
    let observed = null
    const Real = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb }
      observe(el) { observed = { el, cb: this.cb } }
      unobserve() {}
      disconnect() {}
    }
    let height = 200
    try {
      render(<BottomSheet title="Devices" onClose={() => {}}>x</BottomSheet>)
      const sheet = screen.getByRole('dialog')
      Object.defineProperty(sheet, 'offsetHeight', { configurable: true, get: () => height })
      expect(observed?.el).toBe(sheet)
      await vi.waitFor(() => expect(sheet.style.transform).toBe('translateY(0px)'))
      act(() => observed.cb([]))
      const mo = new MutationObserver(() => {})
      mo.observe(sheet, { attributes: true, attributeFilter: ['style'], attributeOldValue: true })
      height = 256
      act(() => observed.cb([]))
      const styles = [...mo.takeRecords().map(r => r.oldValue), sheet.getAttribute('style')]
      mo.disconnect()
      // The taller sheet is put back where its top edge was, with no
      // transition, then eases from there to rest.
      expect(styles.some(st => st.includes('translateY(56px)') && st.includes('transition: none'))).toBe(true)
      expect(sheet.style.transform).toBe('translateY(0px)')
      expect(sheet.style.transition).toContain('transform')
    } finally {
      globalThis.ResizeObserver = Real
    }
  })

  it('closes on a quick downward flick, even a short one (#332)', async () => {
    const onClose = vi.fn()
    let now = 1000
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      render(<BottomSheet title="Rotation" onClose={onClose}>x</BottomSheet>)
      const grabber = screen.getByTestId('sheet-drag-area')
      fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
      now += 40
      fireEvent.pointerMove(grabber, { clientY: 140, pointerId: 1 })
      now += 10
      fireEvent.pointerUp(grabber, { clientY: 150, pointerId: 1 })
      await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
    } finally {
      spy.mockRestore()
    }
  })

  it('a slow short drag still springs back (#332)', async () => {
    const onClose = vi.fn()
    let now = 1000
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      render(<BottomSheet title="Rotation" onClose={onClose}>x</BottomSheet>)
      const grabber = screen.getByTestId('sheet-drag-area')
      fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
      now += 400
      fireEvent.pointerMove(grabber, { clientY: 140, pointerId: 1 })
      now += 400
      fireEvent.pointerUp(grabber, { clientY: 150, pointerId: 1 })
      await new Promise(r => setTimeout(r, 400))
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it('closes with the same decelerating curve as it opens, scrim in step (#332)', async () => {
    render(<BottomSheet title="Rotation" onClose={() => {}}>x</BottomSheet>)
    const sheet = screen.getByRole('dialog')
    await vi.waitFor(() => expect(sheet.style.transform).toBe('translateY(0px)'))
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    await vi.waitFor(() => expect(sheet.style.transform).toBe('translateY(100%)'))
    const curve = 'cubic-bezier(0.2, 0.6, 0.35, 1)'
    expect(sheet.style.transition).toContain(curve)
    const scrim = screen.getByTestId('sheet-scrim')
    expect(scrim.style.transition).toContain(curve)
    const ms = t => parseInt(t.match(/(\d+)ms/)[1], 10)
    expect(ms(scrim.style.transition)).toBe(ms(sheet.style.transition))
  })

  it('after a flick it carries on at the finger speed, so it leaves faster (#332)', async () => {
    let now = 1000
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      render(<BottomSheet title="Rotation" onClose={() => {}}>x</BottomSheet>)
      const sheet = screen.getByRole('dialog')
      Object.defineProperty(sheet, 'offsetHeight', { configurable: true, get: () => 300 })
      await vi.waitFor(() => expect(sheet.style.transform).toBe('translateY(0px)'))
      const grabber = screen.getByTestId('sheet-drag-area')
      fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
      now += 20
      fireEvent.pointerMove(grabber, { clientY: 140, pointerId: 1 })
      now += 10
      fireEvent.pointerUp(grabber, { clientY: 160, pointerId: 1 })
      // 60px in 30ms = 2px/ms; 240px left; the curve starts at 3x its average.
      await vi.waitFor(() => expect(sheet.style.transform).toBe('translateY(100%)'))
      expect(sheet.style.transition).toContain('transform 360ms')
    } finally {
      spy.mockRestore()
    }
  })

  it('a flick still counts when the finger lifts a frame after its last move (#332)', async () => {
    const onClose = vi.fn()
    let now = 1000
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      render(<BottomSheet title="Rotation" onClose={onClose}>x</BottomSheet>)
      const grabber = screen.getByTestId('sheet-drag-area')
      fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 })
      now += 15
      fireEvent.pointerMove(grabber, { clientY: 130, pointerId: 1 })
      now += 15
      fireEvent.pointerMove(grabber, { clientY: 160, pointerId: 1 })
      now += 18
      fireEvent.pointerUp(grabber, { clientY: 160, pointerId: 1 })
      await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
    } finally {
      spy.mockRestore()
    }
  })

  it('leaves room between the drag bar and the title', () => {
    render(<BottomSheet title="Tags" onClose={() => {}}>x</BottomSheet>)
    expect(screen.getByTestId('sheet-grabber').parentElement).toHaveClass('pb-2.5')
  })

  describe('with a subject (#348)', () => {
    const subject = { image: 'https://i.example/c.jpg', title: 'Blue Train', subtitle: 'John Coltrane' }
    // The sheet's list is longer than the sheet, so more room helps.
    function overflow() {
      const body = screen.getByTestId('sheet-body')
      Object.defineProperty(body, 'scrollHeight', { configurable: true, get: () => 900 })
      Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 400 })
    }
    function drag(from, to) {
      const area = screen.getByTestId('sheet-drag-area')
      fireEvent.pointerDown(area, { clientY: from, pointerId: 1 })
      fireEvent.pointerMove(area, { clientY: to, pointerId: 1 })
      fireEvent.pointerUp(area, { clientY: to, pointerId: 1 })
    }

    it('floats the album above the sheet, with the header row folded away', () => {
      render(<BottomSheet title="Rotation" subject={subject} onClose={() => {}}>x</BottomSheet>)
      const sheet = screen.getByRole('dialog', { name: 'Rotation' })
      const float = screen.getByTestId('sheet-subject')
      expect(float).toHaveTextContent('Blue Train')
      expect(float).toHaveTextContent('John Coltrane')
      expect(float.querySelector('img')).not.toBeNull()
      expect(sheet).toHaveAttribute('data-expanded', 'false')
      expect(screen.getByTestId('sheet-subject-row')).toHaveAttribute('aria-hidden', 'true')
    })

    it('dragged up, the album shrinks into a row in the sheet header', () => {
      const onClose = vi.fn()
      render(<BottomSheet title="Rotation" subject={subject} onClose={onClose}>x</BottomSheet>)
      overflow()
      drag(400, 250)
      const sheet = screen.getByRole('dialog', { name: 'Rotation' })
      expect(sheet).toHaveAttribute('data-expanded', 'true')
      const row = screen.getByTestId('sheet-subject-row')
      expect(row).toHaveAttribute('aria-hidden', 'false')
      expect(row).toHaveTextContent('Blue Train')
      expect(screen.getByTestId('sheet-subject')).toHaveAttribute('aria-hidden', 'true')
      expect(onClose).not.toHaveBeenCalled()
    })

    it('stays put when everything already fits, so the album keeps floating', () => {
      render(<BottomSheet title="Rotation" subject={subject} onClose={() => {}}>x</BottomSheet>)
      drag(400, 250)
      expect(screen.getByRole('dialog')).toHaveAttribute('data-expanded', 'false')
      expect(screen.getByTestId('sheet-subject')).toHaveAttribute('aria-hidden', 'false')
    })

    it('a sheet that grows (the Tags sheet) pulls up even when its list fits (#464)', () => {
      render(<BottomSheet title="Tags" subject={subject} grow onClose={() => {}}><div style={{ overflowY: 'auto' }}>x</div></BottomSheet>)
      drag(400, 250)
      expect(screen.getByRole('dialog')).toHaveAttribute('data-expanded', 'true')
    })

    it('folds when a list inside the sheet scrolls on its own, like the Tags list', () => {
      render(<BottomSheet title="Tags" subject={subject} onClose={() => {}}><div data-testid="list" style={{ overflowY: 'auto' }}>x</div></BottomSheet>)
      const list = screen.getByTestId('list')
      Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 900 })
      Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 300 })
      drag(400, 250)
      expect(screen.getByRole('dialog')).toHaveAttribute('data-expanded', 'true')
    })

    it('dragged down to close, the album stops following the sheet and shrinks away', () => {
      render(<BottomSheet title="Rotation" subject={subject} onClose={() => {}}>x</BottomSheet>)
      const area = screen.getByTestId('sheet-drag-area')
      const float = screen.getByTestId('sheet-subject')
      fireEvent.pointerDown(area, { clientY: 400, pointerId: 1 })
      fireEvent.pointerMove(area, { clientY: 480, pointerId: 1 })
      // The sheet is 80px down; past the first 24 the album holds its place.
      expect(float.style.transform).toBe('translateY(-56px) scale(0.832)')
      expect(Number(float.style.opacity)).toBeLessThan(1)
    })

    it('dragged back down, the album floats again before the sheet would close', async () => {
      const onClose = vi.fn()
      render(<BottomSheet title="Rotation" subject={subject} onClose={onClose}>x</BottomSheet>)
      overflow()
      drag(400, 250)
      drag(250, 400)
      expect(screen.getByRole('dialog')).toHaveAttribute('data-expanded', 'false')
      await new Promise(r => setTimeout(r, 400))
      expect(onClose).not.toHaveBeenCalled()
    })
  })
})

