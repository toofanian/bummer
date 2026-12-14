// Record-label grouping for the Library "Labels" sub-view.

export const UNKNOWN_LABEL = 'Unknown'

function labelOf(album) {
  const label = typeof album.label === 'string' ? album.label.trim() : ''
  return label || UNKNOWN_LABEL
}

// Group albums by record label, sorted A–Z with "Unknown" (no label) last.
export function groupByLabel(albums) {
  const map = {}
  for (const album of albums) {
    const name = labelOf(album)
    if (!map[name]) map[name] = []
    map[name].push(album)
  }
  return Object.entries(map)
    .sort(([a], [b]) => {
      if (a === UNKNOWN_LABEL) return 1
      if (b === UNKNOWN_LABEL) return -1
      return a.localeCompare(b)
    })
    .map(([name, albums]) => ({ name, albums }))
}
