/**
 * Comma-separated names that each open their own page (#279): the labels on
 * the album and artist pages, the artists on a label page. Same plain look as
 * the artist links on the album page.
 */
// Text that opens another page: underlined so it reads as a link (#279).
export const LINK_CLASS = 'cursor-pointer underline decoration-text-dim underline-offset-[3px] transition-colors hover:text-accent hover:decoration-accent active:text-accent active:decoration-accent active:opacity-70'

export default function NameLinks({ names, onClick }) {
  if (!onClick) return names.join(', ')
  return names.map((name, i) => (
    <span key={name}>
      {i > 0 && ', '}
      <span
        role="button"
        tabIndex={0}
        className={LINK_CLASS}
        onClick={(e) => { e.stopPropagation(); onClick(name) }}
        onKeyDown={(e) => { if (e.key === 'Enter') onClick(name) }}
      >
        {name}
      </span>
    </span>
  ))
}
