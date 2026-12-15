import AlbumTable from './AlbumTable'
import { plural } from '../lib/libraryGroups'

const NEWEST_FIRST = { key: 'release_date', dir: 'desc' }

// Shared page for one group of albums (a label, an artist…): a slim header
// with back, art, name, menu and album count, then the albums, newest first.
export default function GroupPage({
  name,
  italic = false,
  art = null,
  menu = null,
  metaTestId,
  albums,
  listenCounts = {},
  onBack,
  onPlay,
  tableProps = {},
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 pt-2 pb-3 border-b border-border bg-surface flex-shrink-0 flex items-center gap-3">
        <button
          className="text-sm text-text-dim transition-colors duration-150 hover:text-text bg-transparent border-none cursor-pointer"
          onClick={onBack}
        >
          ← Back
        </button>
        {art}
        <div className="flex-1 min-w-0">
          <h2 className={`font-display font-normal text-[24px] uppercase tracking-[0.02em] leading-none truncate ${italic ? 'italic' : ''}`}>{name}</h2>
          <div data-testid={metaTestId} className="text-xs text-text-dim">{plural(albums.length, 'album')}</div>
        </div>
        {menu}
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <AlbumTable
          albums={albums}
          loading={false}
          onPlay={onPlay}
          listenCounts={listenCounts}
          sortStorageKey="group_album_sort"
          defaultSort={NEWEST_FIRST}
          {...tableProps}
        />
      </div>
    </div>
  )
}
