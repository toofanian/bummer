import { useEffect, useState, useMemo } from 'react'
import { apiFetch } from '../api'
import { useIsMobile } from '../hooks/useIsMobile'
import { useLazyRender } from '../hooks/useLazyRender'
import TabBar from './TabBar'
import { useAlbumDetailsGesture } from '../hooks/useAlbumDetailsGesture'
import AlbumInfoButton from './AlbumInfoButton'

// A Digest album row: tap plays, long-press / right-click / trailing ⓘ
// open the album details sheet.
function DigestAlbumRow({ album, onPlay, onShowDetails, style, children }) {
  const gesture = useAlbumDetailsGesture(onShowDetails ? () => onShowDetails(album.service_id, album) : null)
  return (
    <div {...gesture} onClick={() => onPlay(album.service_id)}
      className="flex items-center gap-2.5 px-4 py-1.5 cursor-pointer select-none [-webkit-touch-callout:none] transition-colors duration-150 hover:bg-surface-2"
      style={style}>
      {children}
      {onShowDetails && <AlbumInfoButton album={album} onShowDetails={onShowDetails} inline />}
    </div>
  )
}

function ChangesSection({ onPlay, session, onShowDetails }) {
  const [days, setDays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/changelog', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) throw new Error('Failed to load changes')
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setDays(json.days)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err.message)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const allEvents = useMemo(() => {
    const flat = []
    for (const day of days) {
      for (const event of day.events) {
        flat.push({ ...event, _date: day.date })
      }
    }
    return flat
  }, [days])

  const { visible, hasMore, sentinelRef } = useLazyRender(allEvents)

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading changes...</div>
  if (error) return <div className="px-4 py-6 text-[#f88] text-sm">Error: {error}</div>
  if (days.length === 0) return <div className="px-4 py-6 text-text-dim text-sm italic">No changes recorded yet.</div>

  const badgeMap = {
    added: { symbol: '+', color: 'text-green-400' },
    removed: { symbol: '\u2212', color: 'text-red-400' },
    bounced: { symbol: '\u2195', color: 'text-amber-400' },
  }

  let lastDate = null

  return (
    <div>
      {visible.map((event, i) => {
        const showDate = event._date !== lastDate
        lastDate = event._date
        const badge = badgeMap[event.type] || badgeMap.added
        const dimStyle = event.type === 'removed' ? { opacity: 0.5 } : {}
        return (
          <div key={`${event.album.service_id}-${i}`}>
            {showDate && (
              <div className="px-4 py-1 text-xs font-bold tracking-wider text-text-dim">{event._date}</div>
            )}
            <DigestAlbumRow album={event.album} onPlay={onPlay} onShowDetails={onShowDetails} style={dimStyle}>
              <span className={`${badge.color} text-xs font-bold flex-shrink-0`}>{badge.symbol}</span>
              {event.album.image_url && <img src={event.album.image_url} alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{event.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{event.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <span className="text-xs text-text-dim flex-shrink-0">{formatTime(event.changed_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      })}
      {hasMore && <div ref={sentinelRef} data-testid="load-more-sentinel" className="h-1" />}
    </div>
  )
}

function HistorySection({ onPlay, session, onShowDetails }) {
  const [days, setDays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/history', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) throw new Error('Failed to load history')
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setDays(json.days)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err.message)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const allPlays = useMemo(() => {
    const flat = []
    for (const day of days) {
      for (const play of day.plays) {
        flat.push({ ...play, _date: day.date })
      }
    }
    return flat
  }, [days])

  const { visible: visiblePlays, hasMore: hasMorePlays, sentinelRef: playsSentinelRef } = useLazyRender(allPlays)

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading history...</div>
  if (error) return <div className="px-4 py-6 text-[#f88] text-sm">Error: {error}</div>
  if (days.length === 0) return <div className="px-4 py-6 text-text-dim text-sm italic">No listening history yet.</div>

  let lastPlayDate = null

  return (
    <div>
      {visiblePlays.map((play, i) => {
        const showDate = play._date !== lastPlayDate
        lastPlayDate = play._date
        return (
          <div key={`${play.album.service_id}-${i}`}>
            {showDate && (
              <div className="px-4 py-1 text-xs font-bold tracking-wider text-text-dim">{play._date}</div>
            )}
            <DigestAlbumRow album={play.album} onPlay={onPlay} onShowDetails={onShowDetails}>
              {play.album.image_url && <img src={play.album.image_url} alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{play.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{play.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <span className="text-xs text-text-dim flex-shrink-0">{formatTime(play.played_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      })}
      {hasMorePlays && <div ref={playsSentinelRef} data-testid="load-more-sentinel" className="h-1" />}
    </div>
  )
}

function StatsSection({ onPlay, session, onShowDetails }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/stats', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) throw new Error('Failed to load stats')
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setStats(json)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err.message)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading stats...</div>
  if (error) return <div className="px-4 py-6 text-[#f88] text-sm">Error: {error}</div>
  if (!stats) return null

  return (
    <div>
      <div className="px-4 pt-2 pb-1 text-xs font-bold tracking-wider uppercase text-text-dim">Top Albums</div>
      {stats.top_albums.map((item, i) => (
        <DigestAlbumRow key={item.album.service_id} album={item.album} onPlay={onPlay} onShowDetails={onShowDetails}>
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.album.image_url && <img src={item.album.image_url} alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-text truncate">{item.album.name ?? 'Unknown album'}</div>
            <div className="text-xs text-text-dim truncate">{item.album.artists?.join(', ') ?? 'Unknown artist'}</div>
          </div>
          <span className="text-xs font-semibold text-text-dim bg-border rounded-full py-0.5 px-[7px] flex-shrink-0">{item.play_count}</span>
        </DigestAlbumRow>
      ))}

      <div className="px-4 pt-4 pb-1 text-xs font-bold tracking-wider uppercase text-text-dim">Top Artists</div>
      {stats.top_artists.map((item, i) => (
        <div key={item.artist} className="flex items-center gap-2.5 px-4 py-1.5">
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={item.artist}
              className="w-8 h-8 rounded-full object-cover flex-shrink-0"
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

export default function DigestView({ onPlay, session, onShowDetails }) {
  const isMobile = useIsMobile()
  const [activeTab, setActiveTab] = useState('changes')

  if (!isMobile) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex flex-shrink-0">
          <div className="flex-1 px-4 py-2 text-sm font-bold tracking-wider uppercase text-text text-center flex items-center justify-center" style={{ height: 40 }}>Library Changes</div>
          <div className="flex-1 px-4 py-2 text-sm font-bold tracking-wider uppercase text-text text-center flex items-center justify-center" style={{ height: 40 }}>Listening History</div>
          <div className="flex-1 px-4 py-2 text-sm font-bold tracking-wider uppercase text-text text-center flex items-center justify-center" style={{ height: 40 }}>Monthly Stats</div>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <ChangesSection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <HistorySection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <StatsSection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <TabBar
        tabs={[
          { id: 'changes', label: 'Changes' },
          { id: 'history', label: 'History' },
          { id: 'stats', label: 'Stats' },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        {activeTab === 'changes' && (
          <>
            <div className="px-4 pt-3 pb-2 text-xs font-bold tracking-wider uppercase text-text-dim">Library Changes</div>
            <ChangesSection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </>
        )}
        {activeTab === 'history' && (
          <>
            <div className="px-4 pt-3 pb-2 text-xs font-bold tracking-wider uppercase text-text-dim">Listening History</div>
            <HistorySection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </>
        )}
        {activeTab === 'stats' && (
          <>
            <div className="px-4 pt-3 pb-2 text-xs font-bold tracking-wider uppercase text-text-dim">Monthly Stats</div>
            <StatsSection onPlay={onPlay} session={session} onShowDetails={onShowDetails} />
          </>
        )}
      </div>
    </div>
  )
}
