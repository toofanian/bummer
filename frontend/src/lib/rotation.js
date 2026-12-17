// Rotation (#312): a level set by hand on each album, never worked out from
// plays. Stored as album_metadata.rotation. Pure functions only. There is no
// Situational level (#362): situations are what tags are for. Old rows may still
// say "situational" in the database; they read as no rotation.

export const ROTATION_LEVELS = [
  { value: 'core', label: 'Core' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
]

// The filter id for albums with no level.
export const UNASSIGNED = 'none'

export const isRotationLevel = v => ROTATION_LEVELS.some(l => l.value === v)

export function rotationLabel(value) {
  if (value === UNASSIGNED) return 'Unassigned'
  return ROTATION_LEVELS.find(l => l.value === value)?.label ?? null
}

/** { service_id: level } from GET /metadata/all ({ service_id: { tier, rotation } }). */
export function rotationMapFromMetadata(metadata) {
  const out = {}
  for (const [id, row] of Object.entries(metadata ?? {})) {
    if (isRotationLevel(row?.rotation)) out[id] = row.rotation
  }
  return out
}

/** Albums per level, plus `none` for albums with no level. */
export function rotationCounts(albums = [], rotationMap = {}) {
  const counts = { core: 0, high: 0, low: 0, [UNASSIGNED]: 0 }
  for (const album of albums) counts[rotationMap[album.service_id] ?? UNASSIGNED] += 1
  return counts
}

export const rotationOf = (rotationMap, albumId) => rotationMap?.[albumId] ?? null
