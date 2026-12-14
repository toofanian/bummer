// Grid of group tiles (a label, an artist…): art on top, name and stat line
// under it. Same column layout as the Collections grid.
export default function GroupGrid({ groups, testIdPrefix, renderArt, statLine, onOpen, isSpecial = () => false, children }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3 md:gap-2 p-3">
      {groups.map(group => (
        <button
          type="button"
          key={group.key}
          data-testid={`${testIdPrefix}-tile-${group.name}`}
          onClick={() => onOpen(group)}
          className="group flex flex-col text-left bg-transparent border-none p-0 cursor-pointer min-w-0"
        >
          <div className="aspect-square w-full">{renderArt(group)}</div>
          <div className="pt-2 min-w-0">
            <div
              className={`text-sm font-medium leading-snug line-clamp-2 break-words group-hover:text-text-hover ${isSpecial(group) ? 'text-text-dim italic' : 'text-text'}`}
              title={group.name}
            >
              {group.name}
            </div>
            <div className="text-xs text-text-dim mt-0.5 truncate">{statLine(group)}</div>
          </div>
        </button>
      ))}
      {children}
    </div>
  )
}
