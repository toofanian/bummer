import { List, LayoutGrid } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

/**
 * Two-button toggle for collection view mode.
 *
 * Controlled component: parent owns the value. Persistence to localStorage
 * is handled separately by `useCollectionsViewMode`.
 *
 * @param {{ value: 'list' | 'grid', onChange: (next: 'list' | 'grid') => void }} props
 */
// App-token colours (the shadcn muted/foreground tokens don't follow the app's
// prefers-color-scheme dark theme). Pressed = inverted pill: in dark mode a
// light pill with a dark icon, in light mode a dark pill with a light icon.
const ITEM_CLASS =
  'tap-target max-md:min-w-11 bg-transparent border-none text-text-dim hover:bg-surface-2 hover:text-text ' +
  'aria-pressed:bg-text aria-pressed:text-bg aria-pressed:hover:bg-text aria-pressed:hover:text-bg'

export function ViewToggle({ value, onChange, label = 'Collections view mode' }) {
  const handleValueChange = (groupValue) => {
    // Base UI ToggleGroup (multiple=false) emits an array; with one item
    // pressed, that array has one element. If the user clicks the active
    // item it does not toggle off (single-select), so we ignore empty.
    const next = groupValue?.[0]
    if (!next || next === value) return
    onChange(next)
  }

  return (
    <ToggleGroup
      value={[value]}
      onValueChange={handleValueChange}
      aria-label={label}
      className="border border-border rounded-lg flex-shrink-0"
    >
      <ToggleGroupItem value="list" aria-label="List view" className={ITEM_CLASS}>
        <List className="size-4" />
      </ToggleGroupItem>
      <ToggleGroupItem value="grid" aria-label="Grid view" className={ITEM_CLASS}>
        <LayoutGrid className="size-4" />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
