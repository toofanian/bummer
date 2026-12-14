import { useState, useEffect } from 'react'

// Matches `grid-cols-2 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8`, the
// tile grid used for Collections, Labels and Artists.
export const TILE_GRID_COLUMNS = [[1280, 8], [1024, 6], [768, 5], [0, 2]]

function columnsFor(breakpoints, width) {
  for (const [min, cols] of breakpoints) {
    if (width >= min) return cols
  }
  return breakpoints[breakpoints.length - 1][1]
}

// Column count of a responsive grid at the current viewport width.
// `breakpoints` is [[minViewportWidth, columns], ...], widest first, or a number.
export function useColumnCount(breakpoints) {
  const fixed = typeof breakpoints === 'number' ? breakpoints : null
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1024 : window.innerWidth))
  useEffect(() => {
    if (fixed != null) return undefined
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [fixed])
  return fixed ?? columnsFor(breakpoints, width)
}
