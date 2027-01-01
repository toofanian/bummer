import { useRef, useState } from 'react'
import PageBar from './PageBar'
import PinnedHeader from './PinnedHeader'
import usePinnedHeader from '../hooks/usePinnedHeader'
import NameLinks, { LINK_CLASS } from './NameLinks'
import AlbumTable from './AlbumTable'
import { plural } from '../lib/libraryGroups'
import ScopeSwitch from './catalog/ScopeSwitch'
import SpotifyAlbums from './catalog/SpotifyAlbums'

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
  return <h3 className="text-[15px] font-semibold text-text mt-7 mb-1.5">{children}</h3>
}

/**
 * Shared page for one group of albums (an artist, a label), laid out like the
 * album page (#263): on desktop a 340px sidebar with Back, art, name and the
 * details, the albums filling the right column; on a phone the header sits
 * above the albums and the details below them.
 *
 * art(sizeClass) draws the big picture; related is { label, names } (the
 * labels of an artist, the artists of a label), with an optional onClick(name)
 * that opens that name's page (#279).
 *
 * thumb is the picture drawn small in the phone's pinned strip (#565).
 *
 * spotify is { load, showArtist, emptyText } when the catalog is available
 * (#365): a switch above the albums then shows everything Spotify has.
 */
export default function GroupPage({
  title,
  name,
  italic = false,
  art = null,
  thumb = null,
  menu = null,
  metaTestId,
  albums,
  related = null,
  listenCounts = {},
  onBack,
  backLabel,
  onPlay,
  tableProps = {},
  spotify = null,
}) {
  const [showAllRelated, setShowAllRelated] = useState(false)
  const [scope, setScope] = useState('library')
  const [spotifyCount, setSpotifyCount] = useState(null)
  const plays = albums.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0)
  const latest = albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
  // Phone (#565): the pinned strip shows once the name reaches the top.
  const scrollRef = useRef(null)
  const nameRef = useRef(null)
  const pinned = usePinnedHeader(scrollRef, nameRef)
  return (
    <div data-testid="group-page" className="flex-1 min-h-0 h-full flex flex-col overflow-hidden">
      {/* The bar stays outside the scroll pane so an iOS bounce can't drag it down (#291). */}
      <PageBar title={title} backLabel={backLabel} onBack={onBack} right={menu} />
      <div className="relative flex-1 min-h-0 flex flex-col">
      <PinnedHeader testId="group-compact-header" shown={pinned} thumb={thumb} title={name} italic={italic} subtitle={plural(albums.length, 'album')} />
      <div ref={scrollRef} data-testid="group-page-scroll" data-nav-scroll="group" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain md:overflow-hidden md:flex md:flex-col">
        <div className="flex flex-col md:grid md:grid-cols-[340px_minmax(0,1fr)] md:flex-1 md:min-h-0">
          <aside data-nav-scroll="group-side" className="contents md:block md:col-start-1 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain md:border-r md:border-border md:px-6 md:pt-5 md:pb-8">
            <div className="order-1 px-5 md:px-0 pt-4 md:pt-0">
              <div className="mt-1 flex justify-center md:block">{art}</div>
              <div className="text-center md:text-left">
                <h2 ref={nameRef} className={`font-display font-normal text-[22px] uppercase tracking-[0.02em] leading-[1.1] mt-4 text-text break-words ${italic ? 'italic' : ''}`}>{name}</h2>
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
                    <Row label={related.label} testId="group-related">
                      <NameLinks names={showAllRelated ? related.names : related.names.slice(0, RELATED_MAX)} onClick={related.onClick} />
                      {!showAllRelated && related.names.length > RELATED_MAX && (
                        <>
                          {' '}
                          <span role="button" tabIndex={0} className={`text-text-dim ${LINK_CLASS}`} onClick={() => setShowAllRelated(true)} onKeyDown={(e) => { if (e.key === 'Enter') setShowAllRelated(true) }}>
                            {`+${related.names.length - RELATED_MAX} more`}
                          </span>
                        </>
                      )}
                    </Row>
                  )}
                </dl>
              </section>
            </div>
          </aside>

          <section aria-label="Albums" data-nav-scroll="group-albums" className="order-2 min-w-0 pt-4 md:pt-0 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
            {spotify && (
              <div className="px-4 md:px-6 pb-3 md:pt-4">
                <ScopeSwitch value={scope} onChange={setScope} libraryCount={albums.length} spotifyCount={spotifyCount} />
              </div>
            )}
            {spotify && scope === 'spotify' ? (
              <div className="px-4 md:px-6 pb-40 md:pb-8">
                <SpotifyAlbums load={spotify.load} showArtist={spotify.showArtist} emptyText={spotify.emptyText} onLoaded={setSpotifyCount} />
              </div>
            ) : (
              <AlbumTable
                albums={albums}
                loading={false}
                onPlay={onPlay}
                listenCounts={listenCounts}
                sortStorageKey="group_album_sort"
                defaultSort={NEWEST_FIRST}
                {...tableProps}
              />
            )}
          </section>
        </div>
      </div>
      </div>
    </div>
  )
}
