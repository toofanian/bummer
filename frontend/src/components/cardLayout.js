// Shared layout for the tiles in CollectionGrid (FolderCard and CollectionCard),
// so every tile in a row is the same height whatever its name length.

// Room above each tile for the folder's stacked-card edge. Collection tiles
// get it too, so folder and collection artwork line up.
export const CARD_TOP_OFFSET_CLASS = 'pt-1.5'

// Fixed caption box: a name clamped to 2 lines (text-sm, leading-snug) plus
// one text-xs line for a folder's item count, plus py-2 padding.
export const CARD_CAPTION_CLASS = 'px-2 py-2 h-[4.5rem] overflow-hidden'
