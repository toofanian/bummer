import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import PageBar from './PageBar'
import PinnedHeader from './PinnedHeader'
import usePinnedHeader from '../hooks/usePinnedHeader'
import { useIsMobile } from '../hooks/useIsMobile'
import NameLinks, { LINK_CLASS } from './NameLinks'
import AlbumTable from './AlbumTable'
import { plural } from '../lib/libraryGroups'
import TabBar from './TabBar'
import { TabStack, TabPane } from './TabPanes'
import { useScrollPager } from '../hooks/useScrollPager'
import SpotifyAlbums from './catalog/SpotifyAlbums'

const NEWEST_FIRST = { key: 'release_date', dir: 'desc' }
const SCOPES = ['library', 'spotify']
const RELATED_MAX = 5
// The phone's pinned strip is h-14; locked tabs sit right under it.
const PINNED_HEADER_H = 56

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
 * (#365): tabs above the albums then switch between the library's albums and
 * everything in the catalogue (#549: full-width tabs with the counts on them,
 * and a swipe between the two lists).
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
  const [pager, setPager] = useState(null)
  const pagerRef = useScrollPager({ tabs: SCOPES, activeTab: scope, onChange: setScope, enabled: !!spotify })
  // The two lists sit side by side. At rest the pager is as tall as the
  // open one, so a short list leaves no gap below it; while a swipe (or the
  // slide after a tap) is under way it is as tall as the taller one, so
  // neither is cut off mid-swipe. The height change is animated.
  const [heights, setHeights] = useState({})
  const [moving, setMoving] = useState(false)
  const lockedTabsRef = useRef(null)
  useLayoutEffect(() => {
    if (!pager) return
    const panes = SCOPES.map(id => pager.querySelector(`[data-tab="${id}"]`)).filter(Boolean)
    const measure = () => setHeights(Object.fromEntries(panes.map(p => [p.dataset.tab, p.offsetHeight || 0])))
    measure()
    if (typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(measure)
    panes.forEach(p => ro.observe(p))
    return () => ro.disconnect()
  }, [pager, scope])
  useEffect(() => {
    if (!pager) return
    let touching = false
    let timer = null
    const onPage = () => {
      const w = pager.clientWidth
      return !w || Math.abs(pager.scrollLeft / w - Math.round(pager.scrollLeft / w)) < 0.01
    }
    const check = () => {
      clearTimeout(timer)
      if (!touching && onPage()) setMoving(false)
      else timer = setTimeout(check, 150)
    }
    const onTouchStart = () => { touching = true; setMoving(true) }
    const onTouchEnd = e => { if (!e.touches?.length) { touching = false; check() } }
    const onScroll = () => {
      const w = pager.clientWidth
      if (w) lockedTabsRef.current?.style.setProperty('--tab-pos', String(Math.round((pager.scrollLeft / w) * 1000) / 1000))
      if (!onPage()) setMoving(true)
      clearTimeout(timer)
      timer = setTimeout(check, 150)
    }
    pager.addEventListener('touchstart', onTouchStart, { passive: true })
    pager.addEventListener('touchend', onTouchEnd, { passive: true })
    pager.addEventListener('touchcancel', onTouchEnd, { passive: true })
    pager.addEventListener('scroll', onScroll, { passive: true })
    pager.addEventListener('scrollend', check, { passive: true })
    return () => {
      clearTimeout(timer)
      pager.removeEventListener('touchstart', onTouchStart)
      pager.removeEventListener('touchend', onTouchEnd)
      pager.removeEventListener('touchcancel', onTouchEnd)
      pager.removeEventListener('scroll', onScroll)
      pager.removeEventListener('scrollend', check)
    }
  }, [pager])
  const pagerHeight = (moving ? Math.max(0, ...Object.values(heights)) : heights[scope]) || null
  const plays = albums.reduce((sum, a) => sum + ((listenCounts ?? {})[a.service_id] || 0), 0)
  const latest = albums.reduce((max, a) => (a.added_at && a.added_at > max ? a.added_at : max), '')
  // Phone (#565): the pinned strip shows once the name reaches the top.
  const scrollRef = useRef(null)
  const nameRef = useRef(null)
  const pinned = usePinnedHeader(scrollRef, nameRef)
  const isMobile = useIsMobile()
  // Phone (#549): the tabs scroll up with the page, then lock under the
  // pinned strip and stay on screen. The locked copy lives outside the scroll
  // pane, beside the strip, so an iOS bounce can't pull it down (#291).
  const tabsRef = useRef(null)
  const [tabsLocked, setTabsLocked] = useState(false)
  const lockTabs = !!spotify && isMobile
  useEffect(() => {
    const pane = scrollRef.current
    if (!pane || !lockTabs) { setTabsLocked(false); return }
    const check = () => {
      const tabs = tabsRef.current
      if (!tabs) return
      setTabsLocked(pane.scrollTop > 0 && tabs.getBoundingClientRect().top <= pane.getBoundingClientRect().top + PINNED_HEADER_H + 1)
    }
    pane.addEventListener('scroll', check, { passive: true })
    return () => pane.removeEventListener('scroll', check)
  }, [lockTabs])
  // Switching lists while the tabs are locked opens the new list at its top,
  // with the tabs still locked (or as near as a short list allows).
  const lockedRef = useRef(false)
  useEffect(() => { lockedRef.current = tabsLocked }, [tabsLocked])
  useEffect(() => {
    const pane = scrollRef.current
    const tabs = tabsRef.current
    if (!lockedRef.current || !pane || !tabs) return
    const offset = tabs.getBoundingClientRect().top - pane.getBoundingClientRect().top - PINNED_HEADER_H
    pane.scrollTop += offset
  }, [scope])
  const scopeTabs = [
    { id: 'library', label: `In your library · ${albums.length}` },
    { id: 'spotify', label: spotifyCount == null ? 'All' : `All · ${spotifyCount}` },
  ]
  function scrollToLists() {
    const pane = scrollRef.current
    const tabs = tabsRef.current
    if (!pane || !tabs) return
    const offset = tabs.getBoundingClientRect().top - pane.getBoundingClientRect().top - PINNED_HEADER_H
    if (offset < 0) pane.scrollTo?.({ top: pane.scrollTop + offset, behavior: 'smooth' })
  }
  // On the phone, with the Library/All tabs, the details belong to the
  // library: they sit at the end of the In your library tab, so All shows
  // only the catalogue (#549). On a wide screen they stay in the side column.
  const detailsInTab = !!spotify && isMobile
  const details = (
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
  )
  return (
    <div data-testid="group-page" className="flex-1 min-h-0 h-full flex flex-col overflow-hidden">
      {/* The bar stays outside the scroll pane so an iOS bounce can't drag it down (#291).
          No scroll anchoring: the album pager changes height while swiping,
          and the page would jump to keep the details below it in place. */}
      <PageBar title={title} backLabel={backLabel} onBack={onBack} right={menu} />
      <div className="relative flex-1 min-h-0 flex flex-col">
      <PinnedHeader testId="group-compact-header" shown={pinned || tabsLocked} thumb={thumb} title={name} italic={italic} subtitle={plural(albums.length, 'album')} />
      {tabsLocked && (
        <div ref={lockedTabsRef} data-testid="group-tabs-pinned" className="md:hidden absolute inset-x-0 z-[4] bg-bg" style={{ top: PINNED_HEADER_H }}>
          <TabBar
            tabs={scopeTabs}
            activeTab={scope}
            onTabChange={id => { if (id === scope) scrollToLists(); else setScope(id) }}
            ariaLabel="Show albums"
          />
        </div>
      )}
      <div ref={scrollRef} data-testid="group-page-scroll" data-nav-scroll="group" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain [overflow-anchor:none] md:overflow-hidden md:flex md:flex-col">
        <div className="flex flex-col md:grid md:grid-cols-[340px_minmax(0,1fr)] md:flex-1 md:min-h-0">
          <aside data-nav-scroll="group-side" className="contents md:block md:col-start-1 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain md:border-r md:border-border md:px-6 md:pt-5 md:pb-8">
            <div className="order-1 px-5 md:px-0 pt-4 md:pt-0">
              <div className="mt-1 flex justify-center md:block">{art}</div>
              <div className="text-center md:text-left">
                <h2 ref={nameRef} className={`font-display font-normal text-[22px] uppercase tracking-[0.02em] leading-[1.1] mt-4 text-text break-words ${italic ? 'italic' : ''}`}>{name}</h2>
                {!spotify && <div data-testid={metaTestId} className="text-base text-text-dim mt-1">{plural(albums.length, 'album')}</div>}
              </div>
            </div>

            {!detailsInTab && (
              <div className="order-3 px-5 md:px-0 pb-40 md:pb-0">
                {details}
              </div>
            )}
          </aside>

          <section aria-label="Albums" data-nav-scroll="group-albums" className="order-2 min-w-0 pt-4 md:pt-0 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
            {spotify ? (
              <div className="md:pt-2">
                {/* On a wide screen the album column scrolls on its own and the tabs stick to its top. */}
                <div ref={tabsRef} data-testid="group-tabs" className="md:sticky md:top-0 md:z-[2] md:bg-bg">
                  <TabBar tabs={scopeTabs} activeTab={scope} onTabChange={setScope} ariaLabel="Show albums" />
                </div>
                <TabStack
                  ref={el => { pagerRef(el); setPager(el) }}
                  paged
                  className="items-start mt-3"
                  style={pagerHeight ? { height: pagerHeight, transition: 'height 200ms ease-out' } : undefined}
                  testId="group-album-pager"
                >
                  <TabPane tabId="library" paged active={scope === 'library'} className="self-start" testId="group-albums-library">
                    <AlbumTable
                      albums={albums}
                      loading={false}
                      onPlay={onPlay}
                      listenCounts={listenCounts}
                      sortStorageKey="group_album_sort"
                      defaultSort={NEWEST_FIRST}
                      {...tableProps}
                    />
                    {detailsInTab && <div className="px-5 pt-2 pb-8">{details}</div>}
                  </TabPane>
                  {/* Built with the page, so its catalogue lookup starts at once. */}
                  <TabPane tabId="spotify" paged eager active={scope === 'spotify'} className="self-start px-4 md:px-6 pb-8" testId="group-albums-all">
                    <SpotifyAlbums load={spotify.load} showArtist={spotify.showArtist} emptyText={spotify.emptyText} onLoaded={(n, complete) => setSpotifyCount(complete === false ? `${n}+` : n)} />
                  </TabPane>
                </TabStack>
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
