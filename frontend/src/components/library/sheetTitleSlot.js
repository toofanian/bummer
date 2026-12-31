import { createContext, useContext } from 'react'

// Where SheetTitleActions draws (#439): the two ends of a BottomSheet's title
// row. Null outside a sheet.
export const TitleSlot = createContext(null)

/** Whether there is a sheet title row to draw SheetTitleActions in. */
export function useSheetTitleSlot() {
  return useContext(TitleSlot) != null
}
