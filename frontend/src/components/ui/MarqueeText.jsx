import { useLayoutEffect, useRef, useState } from 'react'

// One line of text that, when it is too long to fit, glides sideways to show
// the rest and back, pausing at each end (#344: long track names in the
// player). Text that fits, and everyone who asked for reduced motion, gets a
// plain truncated line instead.
const SPEED = 30 // px per second while moving
const MOVING = 0.6 // share of the cycle spent moving (see @keyframes marquee)

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

export default function MarqueeText({ children, className = '', ...rest }) {
  const boxRef = useRef(null)
  const textRef = useRef(null)
  const [shift, setShift] = useState(0)

  useLayoutEffect(() => {
    const box = boxRef.current
    const text = textRef.current
    if (!box || !text) return undefined
    const measure = () => {
      const hidden = text.scrollWidth - box.clientWidth
      const next = hidden > 1 && !reducedMotion() ? Math.ceil(hidden) : 0
      setShift(prev => (prev === next ? prev : next))
    }
    measure()
    if (typeof ResizeObserver !== 'function') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [children])

  const scrolling = shift > 0
  const seconds = Math.max(4, (2 * shift) / SPEED / MOVING)

  return (
    <span ref={boxRef} {...rest} data-marquee-box="" data-scrolling={scrolling ? '' : undefined} className={`block min-w-0 overflow-hidden whitespace-nowrap ${className}`}>
      <span
        ref={textRef}
        data-marquee-text=""
        className={scrolling ? 'inline-block' : 'block truncate'}
        style={scrolling ? {
          '--marquee-shift': `-${shift}px`,
          animationName: 'marquee',
          animationDuration: `${seconds.toFixed(2)}s`,
          animationTimingFunction: 'ease-in-out',
          animationIterationCount: 'infinite',
        } : undefined}
      >
        {children}
      </span>
    </span>
  )
}
