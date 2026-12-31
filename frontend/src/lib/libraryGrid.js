// Library grid columns (#487): one rule for the album, artist and label grids
// and for search's More tiles, so both sections line up.
export const GRID_GAP = { desktop: 12, phone: 4 }

// Phone: three across. Desktop tiles are the size of a Home tile: about a
// twelfth of the window.
export function gridColumns(width, isMobile) {
  if (isMobile) return 3
  if (!width) return 6
  const target = window.innerWidth / 12 - 8
  return Math.max(2, Math.floor((width + GRID_GAP.desktop) / (target + GRID_GAP.desktop)))
}

export function gridStyle(width, isMobile) {
  const gap = isMobile ? GRID_GAP.phone : GRID_GAP.desktop
  return { gridTemplateColumns: `repeat(${gridColumns(width, isMobile)}, minmax(0, 1fr))`, columnGap: gap, rowGap: gap }
}
