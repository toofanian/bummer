import { arrayMove } from '@dnd-kit/sortable'

// Move `activeId` to `overId`'s position in `orderedIds`. Returns the input
// unchanged when the ids are equal or either is missing.
export function computeReorder(orderedIds, activeId, overId) {
  if (activeId === overId) return orderedIds
  const oldIndex = orderedIds.indexOf(activeId)
  const newIndex = orderedIds.indexOf(overId)
  if (oldIndex < 0 || newIndex < 0) return orderedIds
  return arrayMove(orderedIds, oldIndex, newIndex)
}
