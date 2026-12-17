import { describe, it, expect, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import MarqueeText from './MarqueeText'

// jsdom has no layout: fake the box and text widths.
function fakeWidths(box, text) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.dataset.marqueeBox != null ? box : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return this.dataset.marqueeText != null ? text : 0 } })
}

describe('MarqueeText (#344)', () => {
  afterEach(() => {
    delete HTMLElement.prototype.clientWidth
    delete HTMLElement.prototype.scrollWidth
  })

  it('a name that fits stays still and is not duplicated', () => {
    fakeWidths(200, 150)
    render(<MarqueeText className="text-sm">Short song</MarqueeText>)
    const box = screen.getByText('Short song').closest('[data-marquee-box]')
    expect(box).not.toHaveAttribute('data-scrolling')
    expect(screen.getByText('Short song').style.animationName).toBe('')
  })

  it('a name that is cut off scrolls by the hidden amount', () => {
    fakeWidths(200, 290)
    render(<MarqueeText>Little Red Corvette - 2019 Remaster</MarqueeText>)
    const text = screen.getByText('Little Red Corvette - 2019 Remaster')
    expect(text.closest('[data-marquee-box]')).toHaveAttribute('data-scrolling')
    expect(text.style.getPropertyValue('--marquee-shift')).toBe('-90px')
    expect(text.style.animationName).toBe('marquee')
  })

  it('keeps its text readable as one label', () => {
    fakeWidths(200, 290)
    render(<MarqueeText>Long name here</MarqueeText>)
    expect(screen.getAllByText('Long name here')).toHaveLength(1)
  })
})
