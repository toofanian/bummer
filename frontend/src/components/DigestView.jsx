import NoCover from './ui/NoCover'
import { dayLabel } from '../utils/dayLabel'
import { RowsSkeleton } from './ui/Skeleton'
import { albumArtProps, decodeAhead } from '../lib/albumArt'
import { memo, useEffect, useState, useMemo, useRef } from 'react'
import { apiFetch } from '../api'
import { errorFromResponse } from '../errors'
import ErrorState from './ErrorState'
import { useIsMobile } from '../hooks/useIsMobile'
import VirtualList from './virtual/VirtualList'
import TabBar from './TabBar'
import { TabStack, TabPane } from './TabPanes'
import { useScrollPager } from '../hooks/useScrollPager'
import { buildTimeline, localDay } from '../lib/historyTimeline'
import { PlayIcon, TagIcon } from './icons'
import { RotationSymbol } from './library/RotationMenu'

// What the user did with a changed album (#469): played it, tagged it, gave
// it a rotation level. Lit when done, faint when not, so albums added and
// never touched stand out.
const CHEVRONS = [14.5, 10.25, 6]
function NoRotationSymbol() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      {CHEVRONS.map(y => <path key={y} d={`M2 ${y} 8 ${y - 4.5} 14 ${y} 14 ${y - 2.4} 8 ${y - 6.9} 2 ${y - 2.4}Z`} fill="currentColor" />)}
    </svg>
  )
}

function Mark({ name, on, children }) {
  return (
    <span data-mark={name} data-on={on ? 'true' : 'false'}
      className={`w-4 h-4 flex items-center justify-center ${on ? 'text-text' : 'text-text-dim opacity-30'}`}>
      {children}
    </span>
  )
}

function CurationMarks({ played, tagged, rotation }) {
  const label = `${played ? 'Played' : 'Not played'}, ${tagged ? 'tagged' : 'not tagged'}, ${rotation ? 'in rotation' : 'no rotation'}`
  return (
    <span role="img" aria-label={label} className="flex items-center gap-1.5 flex-shrink-0">
      <Mark name="played" on={played}><PlayIcon size={11} /></Mark>
      <Mark name="tagged" on={tagged}><TagIcon size={13} /></Mark>
      <Mark name="rotation" on={!!rotation}>{rotation ? <RotationSymbol level={rotation} size={14} /> : <NoRotationSymbol />}</Mark>
    </span>
  )
}
// A Digest album row: tap opens the album page.
function DigestAlbumRow({ album, onPlay, onOpenAlbum, style, curation, children }) {
  return (
    <div data-curation={curation ? '' : undefined} onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else onPlay(album.service_id) }}
      className="flex items-center gap-2.5 px-4 py-1.5 cursor-pointer transition-colors duration-150 hover:bg-hover active:bg-selected"
      style={style}>
      {children}
    </div>
  )
}

// One Digest section's data. Fetched when the section is built, and again
// each time its tab is opened (#295): the screen stays mounted, so a
// refresh replaces what is shown without a loading line in between, and a
// failed refresh keeps the last data.
function useDigestData(path, session, active) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const hasData = useRef(false)

  // Also loaded when built hidden ahead of time (TabPane preload), so the
  // first open of the tab shows data, not a loading line.
  useEffect(() => {
    if (!active && hasData.current) return
    let cancelled = false
    apiFetch(path, { background: hasData.current }, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) return errorFromResponse(res).then(e => { throw e })
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        hasData.current = true
        setData(json)
        setError(null)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled || hasData.current) return
        setError(err)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [attempt, active])  // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => {
    setError(null)
    setLoading(true)
    setAttempt(a => a + 1)
  }
  return { data, loading, error, retry }
}

const EMPTY = []

function ChangesSection({ onPlay, session, onOpenAlbum, active = true, listenCounts, albumCollectionMap, rotationMap }) {
  const { data, loading, error, retry } = useDigestData('/digest/changelog', session, active)
  const days = data?.days ?? EMPTY

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const allEvents = useMemo(() => {
    const flat = []
    for (const day of days) {
      day.events.forEach((event, i) => {
        flat.push({ ...event, _date: day.date, _showDate: i === 0, _key: `${day.date}-${event.album.service_id}-${i}` })
      })
    }
    return flat
  }, [days])

  if (loading) return <RowsSkeleton testId="digest-loading" />
  if (error) return <ErrorState error={error} onRetry={retry} fullScreen={false} />
  if (days.length === 0) return <div className="px-4 py-6 text-text-dim text-sm">No changes recorded yet.</div>

  const badgeMap = {
    added: { symbol: '+', color: 'text-green-400 [@media(prefers-color-scheme:light)]:text-green-700' },
    removed: { symbol: '\u2212', color: 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' },
    // ± for removed and added back: a plain glyph (↕ shows as an emoji on iOS).
    bounced: { symbol: '\u00b1', color: 'text-accent' },
  }

  // Only the events near the viewport are rendered (#248).
  return (
    <VirtualList
      items={allEvents}
      getKey={event => event._key}
      estimateSize={i => (allEvents[i]._showDate ? 72 : 48)}
      restoreKey="digest-changes"
      renderItem={event => {
        const badge = badgeMap[event.type] || badgeMap.added
        const dimStyle = event.type === 'removed' ? { opacity: 0.5 } : {}
        const id = event.album.service_id
        return (
          <div>
            {event._showDate && (
              <div className="mx-4 mt-3 pb-1.5 text-[13px] font-semibold text-text-dim">{dayLabel(event._date)}</div>
            )}
            <DigestAlbumRow album={event.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum} style={dimStyle} curation>
              <span aria-hidden="true" className={`${badge.color} w-3 text-center text-xs font-bold flex-shrink-0`}>{badge.symbol}</span>
              {event.album.image_url ? <img ref={decodeAhead} {...albumArtProps(event.album.image_url, 36, 300)} alt="" className="bg-surface-2 w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" /> : <NoCover className="w-9 h-9 rounded-[3px] flex-shrink-0" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{event.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{event.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <CurationMarks
                played={(listenCounts?.[id] ?? 0) > 0}
                tagged={(albumCollectionMap?.[id]?.length ?? 0) > 0}
                rotation={rotationMap?.[id] ?? null}
              />
              <span className="text-xs text-text-dim flex-shrink-0 w-14 text-right">{formatTime(event.changed_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      }}
    />
  )
}

function HistorySection({ onPlay, session, onOpenAlbum, active = true }) {
  const { data, loading, error, retry } = useDigestData('/digest/history', session, active)
  const days = data?.days ?? EMPTY

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const gaps = data?.gaps ?? EMPTY
  const allPlays = useMemo(() => buildTimeline(days, gaps), [days, gaps])

  // A gap spanning midnight names the day it started on.
  function formatGapStart(gap) {
    if (localDay(gap.start) === localDay(gap.end)) return formatTime(gap.start)
    const weekday = new Date(gap.start).toLocaleDateString('en-US', { weekday: 'short' })
    return `${weekday} ${formatTime(gap.start)}`
  }

  if (loading) return <RowsSkeleton testId="digest-loading" />
  if (error) return <ErrorState error={error} onRetry={retry} fullScreen={false} />
  if (allPlays.length === 0) return <div className="px-4 py-6 text-text-dim text-sm">No listening history yet.</div>

  // Only the plays near the viewport are rendered (#248).
  return (
    <VirtualList
      items={allPlays}
      getKey={play => play._key}
      estimateSize={i => (allPlays[i].gap ? 37 : 48) + (allPlays[i]._showDate ? 24 : 0)}
      restoreKey="digest-history"
      renderItem={play => {
        const dateHeading = play._showDate && (
          <div className="mx-4 mt-3 pb-1.5 text-[13px] font-semibold text-text-dim">{dayLabel(play._date)}</div>
        )
        if (play.gap) {
          // Listening that wasn't tracked (#424).
          return (
            <div>
              {dateHeading}
              <div data-testid="history-gap" className="flex items-center gap-2 px-4 py-2.5">
                <div className="flex-1 border-t border-dashed border-hover-border" />
                <span className="text-xs text-text-dim tabular-nums flex-shrink-0">{formatGapStart(play)} – {formatTime(play.end)}</span>
                <div className="flex-1 border-t border-dashed border-hover-border" />
              </div>
            </div>
          )
        }
        return (
          <div>
            {dateHeading}
            <DigestAlbumRow album={play.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum}>
              {play.album.image_url ? <img ref={decodeAhead} {...albumArtProps(play.album.image_url, 36, 300)} alt="" className="bg-surface-2 w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" /> : <NoCover className="w-9 h-9 rounded-[3px] flex-shrink-0" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{play.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{play.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <span className="text-xs text-text-dim flex-shrink-0">{formatTime(play.played_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      }}
    />
  )
}

function StatsSection({ onPlay, session, onOpenAlbum, active = true }) {
  const { data, loading, error, retry } = useDigestData('/digest/stats', session, active)
  const stats = data

  if (loading) return <RowsSkeleton testId="digest-loading" />
  if (error) return <ErrorState error={error} onRetry={retry} fullScreen={false} />
  if (!stats) return null

  return (
    <div>
      <h3 className="px-4 pt-3 pb-1.5 text-[15px] font-semibold text-text">Top Albums</h3>
      {(stats.top_albums ?? EMPTY).map((item, i) => (
        <DigestAlbumRow key={item.album.service_id} album={item.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum}>
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.album.image_url ? <img ref={decodeAhead} {...albumArtProps(item.album.image_url, 36, 300)} alt="" className="bg-surface-2 w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" /> : <NoCover className="w-9 h-9 rounded-[3px] flex-shrink-0" />}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-text truncate">{item.album.name ?? 'Unknown album'}</div>
            <div className="text-xs text-text-dim truncate">{item.album.artists?.join(', ') ?? 'Unknown artist'}</div>
          </div>
          <span className="text-xs font-semibold text-text-dim bg-border rounded-full py-0.5 px-[7px] flex-shrink-0">{item.play_count}</span>
        </DigestAlbumRow>
      ))}

      <h3 className="px-4 pt-5 pb-1.5 text-[15px] font-semibold text-text">Top Artists</h3>
      {(stats.top_artists ?? EMPTY).map((item, i) => (
        <div key={item.artist} className="flex items-center gap-2.5 px-4 py-1.5">
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.image_url ? (
            <img ref={decodeAhead}
              {...albumArtProps(item.image_url, 32, 300)}
             
             
              alt={item.artist}
              className="bg-surface-2 w-8 h-8 rounded-full object-cover flex-shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-dim text-sm font-semibold flex-shrink-0">
              {item.artist.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-text truncate">{item.artist}</div>
          </div>
          <span className="text-xs font-semibold text-text-dim bg-border rounded-full py-0.5 px-[7px] flex-shrink-0">{item.play_count}</span>
        </div>
      ))}
    </div>
  )
}

const SUB_TABS = [
  { id: 'changes', Section: ChangesSection },
  { id: 'history', Section: HistorySection },
  { id: 'stats', Section: StatsSection },
]
const SUB_TAB_IDS = SUB_TABS.map(t => t.id)

function DigestView({ onPlay, session, onOpenAlbum, active = true, listenCounts, albumCollectionMap, rotationMap }) {
  const curation = { listenCounts, albumCollectionMap, rotationMap }
  const isMobile = useIsMobile()
  const [activeTab, setActiveTab] = useState('changes')
  // Phone: swipe left/right for the next/previous sub-tab (#326).
  const swipeRef = useScrollPager({ tabs: SUB_TAB_IDS, activeTab, onChange: setActiveTab, enabled: isMobile })

  if (!isMobile) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex flex-shrink-0" data-tour="digest-tabs">
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Library Changes</div>
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Listening History</div>
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Monthly Stats</div>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <ChangesSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} active={active} {...curation} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <HistorySection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} active={active} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <StatsSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} active={active} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <TabBar
        tabs={[
          { id: 'changes', label: 'Changes' },
          { id: 'history', label: 'History' },
          { id: 'stats', label: 'Stats' },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        tour="digest-tabs"
      />
      {/* Each sub-tab stays built once opened; switching only hides it (#295). */}
      <TabStack ref={swipeRef} paged className="flex-1">
        {SUB_TABS.map(({ id, Section }) => (
          <TabPane key={id} tabId={id} paged active={activeTab === id} className="overflow-y-auto overflow-x-hidden overscroll-y-contain">
            <Section onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} active={active} {...curation} />
          </TabPane>
        ))}
      </TabStack>
    </div>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(DigestView)
