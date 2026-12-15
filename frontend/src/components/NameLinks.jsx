/**
 * Comma-separated names that each open their own page (#279): the labels on
 * the album and artist pages, the artists on a label page. Same plain look as
 * the artist links on the album page.
 */
export default function NameLinks({ names, onClick }) {
  if (!onClick) return names.join(', ')
  return names.map((name, i) => (
    <span key={name}>
      {i > 0 && ', '}
      <span
        role="button"
        tabIndex={0}
        className="cursor-pointer hover:underline"
        onClick={(e) => { e.stopPropagation(); onClick(name) }}
        onKeyDown={(e) => { if (e.key === 'Enter') onClick(name) }}
      >
        {name}
      </span>
    </span>
  ))
}
