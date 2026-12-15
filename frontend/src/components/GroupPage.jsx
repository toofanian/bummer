import { ChevronLeftIcon } from 'lucide-react'
import AlbumTable from './AlbumTable'
import { plural } from '../lib/libraryGroups'

const NEWEST_FIRST = { key: 'release_date', dir: 'desc' }
const RELATED_MAX = 5

function formatDay(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

function Row({ label, children, testId }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-20 flex-shrink-0 text-text-dim">{label}</dt>
      <dd className="flex-1 min-w-0 text-text" data-testid={testId}>{children}</dd>
    </div>
  )
}

function SectionTitle({ children }) {
  return <h3 className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim mt-6 mb-1 pb-1 border-b border-accent">{children}</h3>
}

/**
 * Shared page for one group of albums (an artist, a label), laid out like the
 * album page (#263): on desktop a 340px sidebar with Back, art, name and the
 * details, the albums filling the right column; on a phone the header sits
 * above the albums and the details below them.
 *
 * art(sizeClass) draws the big picture; related is { label, names } (the
 * labels of an artist, the artists of a label).
 */
export default function GroupPage({
  name,
  italic = false,
  art = null,
  menu = null,
  metaTestId,
  albums,
  related = null,
  listenCounts = {},
  onBack,
  onPlay,
  tableProps = {},
}) {
  const plays = albums.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0)
  const latest = albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
  return (
    <div data-testid="group-page" className="flex-1 min-h-0 h-full overflow-y-auto overflow-x-hidden overscroll-y-contain md:overflow-hidden">
      <div className="flex flex-col md:grid md:grid-cols-[340px_minmax(0,1fr)] md:h-full">
        <aside className="contents md:block md:col-start-1 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain md:border-r md:border-border md:px-6 md:pt-5 md:pb-8">
          <div className="order-1 px-5 md:px-0 pt-3 md:pt-0">
            <div className="flex items-center justify-between">
              <button
                type="button"
                aria-label="Back"
                onClick={onBack}
                className="flex items-center gap-0.5 -ml-1.5 px-1.5 py-1 min-h-9 bg-transparent border-none text-sm text-text-dim hover:text-text cursor-pointer"
              >
                <ChevronLeftIcon size={16} aria-hidden="true" />
                Back
              </button>
              {menu}
            </div>
            <div className="mt-3 flex justify-center md:block">{art}</div>
            <div className="text-center md:text-left">
              <h2 className={`font-display font-normal text-[30px] uppercase tracking-[0.01em] leading-[1.05] mt-4 text-text break-words ${italic ? 'italic' : ''}`}>{name}</h2>
              <div data-testid={metaTestId} className="text-base text-text-dim mt-1">{plural(albums.length, 'album')}</div>
            </div>
          </div>

          <div className="order-3 px-5 md:px-0 pb-40 md:pb-0">
            <section>
              <SectionTitle>Your library</SectionTitle>
              <dl>
                <Row label="Plays" testId="group-plays-total">{plays}</Row>
                {latest && <Row label="Last added">{formatDay(latest)}</Row>}
                {related?.names?.length > 0 && (
                  <Row label={related.label}>
                    {related.names.slice(0, RELATED_MAX).join(', ')}
                    {related.names.length > RELATED_MAX && <span className="text-text-dim">{` +${related.names.length - RELATED_MAX} more`}</span>}
                  </Row>
                )}
              </dl>
            </section>
          </div>
        </aside>

        <section aria-label="Albums" className="order-2 min-w-0 pt-4 md:pt-0 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
          <AlbumTable
            albums={albums}
            loading={false}
            onPlay={onPlay}
            listenCounts={listenCounts}
            sortStorageKey="group_album_sort"
            defaultSort={NEWEST_FIRST}
            {...tableProps}
          />
        </section>
      </div>
    </div>
  )
}
